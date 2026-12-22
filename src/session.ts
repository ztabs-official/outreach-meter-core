import {
  check,
  digest,
  input,
  json,
  Problem,
  token,
  type Env,
} from "./common.ts";

type User = { email: string; workspace: string; salt: string; hash: string };
const lifetime = 8 * 60 * 60;
const invalid = "Email or password is incorrect.";
const exampleSalt = "outreach-meter-local-example-001";

function users(env: Env): User[] {
  let accounts: unknown;
  try {
    accounts = JSON.parse(env.DASHBOARD_USERS || "[]");
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Problem(503, "Invalid dashboard configuration");
  }
  check(Array.isArray(accounts), 503, "Invalid dashboard configuration");
  const seen = new Set<string>();
  for (const user of accounts) {
    check(
      user &&
        typeof user.email === "string" &&
        user.email === user.email.toLowerCase() &&
        !seen.has(user.email) &&
        typeof user.workspace === "string" &&
        typeof user.hash === "string" &&
        typeof user.salt === "string" &&
        /^[a-f0-9]{64}$/.test(user.hash) &&
        (/^[a-f0-9]{32}$/.test(user.salt) ||
          (user.salt === exampleSalt &&
            /^http:\/\/127\.0\.0\.1:\d+$/.test(env.APP_ORIGIN))),
      503,
      "Invalid dashboard configuration",
    );
    seen.add(user.email);
  }
  return accounts;
}

function requireBrowser(req: Request, env: Env) {
  check(req.headers.get("X-Meter-UI") === "1", 401, "Sign in required");
  const source = req.headers.get("Origin");
  check(
    source === env.APP_ORIGIN || (source === null && req.method === "GET"),
    403,
    "Invalid origin",
  );
}

function cookieName(env: Env) {
  const url = new URL(env.APP_ORIGIN);
  return url.protocol === "https:" ? "__Host-meter" : "meter_" + url.port;
}
function sessionId(req: Request, env: Env) {
  const prefix = cookieName(env) + "=";
  return req.headers
    .get("Cookie")
    ?.split(/;\s*/)
    .find((pair) => pair.startsWith(prefix))
    ?.slice(prefix.length);
}
function response(env: Env, value: string) {
  const res = json({ ok: true });
  res.headers.set(
    "Set-Cookie",
    cookieName(env) +
      "=" +
      value +
      "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
      (value ? lifetime : 0) +
      (env.APP_ORIGIN.startsWith("https:") ? "; Secure" : ""),
  );
  return res;
}

// Bind sessions to the current account record. Removing or rotating it revokes access.
export function identity(env: Env, user: User) {
  return digest(
    JSON.stringify([
      env.APP_ORIGIN,
      user.email,
      user.workspace,
      user.salt,
      user.hash,
    ]),
  );
}

export async function sessionIdentity(req: Request, env: Env) {
  const id = sessionId(req, env);
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return;
  return env.DB.prepare(
    "SELECT identity_hash FROM browser_sessions WHERE id=? AND expires>?",
  )
    .bind(await digest(id), Date.now())
    .first<string>("identity_hash");
}
async function currentWorkspace(req: Request, env: Env) {
  const subject = await sessionIdentity(req, env);
  if (!subject) return;
  for (const account of users(env))
    if ((await identity(env, account)) === subject) return account.workspace;
}

export async function browserWorkspace(req: Request, env: Env) {
  requireBrowser(req, env);
  const workspace = await currentWorkspace(req, env);
  check(workspace, 401, "Sign in required");
  return workspace;
}

export async function passwordHash(password: string, salt: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: encoder.encode(salt),
      iterations: 100000,
    },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
async function matches(password: string, user?: User) {
  const computed = await passwordHash(password, user?.salt ?? exampleSalt);
  const expected = user?.hash ?? "0".repeat(64);
  let diff = 0;
  for (let i = 0; i < computed.length; i++)
    diff |= computed.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export async function auth(req: Request, env: Env, workspaces: string[]) {
  requireBrowser(req, env);
  const path = new URL(req.url).pathname;
  if (path === "/auth/session" && req.method === "GET") {
    const workspace = await currentWorkspace(req, env);
    return json({ signedIn: !!workspace && workspaces.includes(workspace) });
  }
  check(req.method === "POST", 405, "POST required");
  const previous = sessionId(req, env);
  const db = env.DB;
  if (path === "/auth/logout") {
    if (previous)
      await db
        .prepare("DELETE FROM browser_sessions WHERE id=?")
        .bind(await digest(previous))
        .run();
    return response(env, "");
  }
  check(path === "/auth/login", 404, "Unknown action");
  const { email, password } = await input(req, ["email", "password"]);
  check(
    typeof email === "string" &&
      email.length <= 254 &&
      typeof password === "string" &&
      password.length > 0 &&
      password.length <= 512,
    400,
    invalid,
  );
  const now = Date.now();
  const source = await digest(req.headers.get("CF-Connecting-IP") || "local");
  await db.batch([
    db.prepare("DELETE FROM login_attempts WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM browser_sessions WHERE expires<=?").bind(now),
  ]);
  const count = await db
    .prepare(
      "INSERT INTO login_attempts VALUES(?,1,?) ON CONFLICT(source) DO UPDATE SET count=count+1 RETURNING count",
    )
    .bind(source, now + 300000)
    .first<number>("count");
  check(
    count && count <= 20,
    429,
    "Too many attempts. Try again in five minutes.",
  );
  const accounts = users(env);
  check(
    accounts.length,
    503,
    "Sign-in is not configured. Ask your workspace administrator for access.",
  );
  const user = accounts.find((u) => u.email === email.trim().toLowerCase());
  check(
    (await matches(password, user)) &&
      user &&
      workspaces.includes(user.workspace),
    401,
    invalid,
  );
  const id = token() + token();
  await db.batch([
    db
      .prepare("DELETE FROM browser_sessions WHERE id=?")
      .bind(await digest(previous ?? "")),
    db
      .prepare("INSERT INTO browser_sessions VALUES(?,?,?)")
      .bind(await digest(id), await identity(env, user), now + lifetime * 1000),
  ]);
  return response(env, id);
}
