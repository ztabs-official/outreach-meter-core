export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_ORIGIN: string;
  TRACK_ORIGIN?: string;
  API_TOKEN?: string;
  DASHBOARD_USERS?: string;
  SITE_HOSTS?: string;
  WEBHOOK_URL?: string;
  WEBHOOK_SECRET?: string;
}
export interface Scope {
  tenant: string;
  origin: string;
  sites: string[];
  limit: number;
  hook?: { url: string; secret: string };
}
export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export function check(
  ok: unknown,
  status = 400,
  message = "Invalid request",
): asserts ok {
  if (!ok) throw new Problem(status, message);
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export async function handle(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    console.error(
      "Meter request failed",
      e instanceof Error ? e.name : "Unknown error",
    );
    return json({ error: "Internal service error" }, 500);
  }
}
export async function input(req: Request, keys: string[]) {
  check(
    req.headers.get("content-type")?.split(";")[0].trim() ===
      "application/json",
    415,
    "Use application/json",
  );
  check(
    Number(req.headers.get("content-length")) <= 32768,
    413,
    "Request too large",
  );
  const reader = req.body?.getReader();
  check(reader);
  let size = 0,
    raw = "";
  const decoder = new TextDecoder();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    check(size <= 32768, 413, "Request too large");
    raw += decoder.decode(value, { stream: true });
  }
  let data: unknown;
  try {
    data = JSON.parse(raw + decoder.decode());
  } catch {
    throw new Problem(400, "Invalid JSON");
  }
  check(
    data &&
      typeof data === "object" &&
      !Array.isArray(data) &&
      Object.keys(data).every((k) => keys.includes(k)),
    400,
    "Unexpected fields",
  );
  return data as Record<string, unknown>;
}
export function ref(v: unknown): string {
  check(
    typeof v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v),
    400,
    "Expected an opaque ID",
  );
  return v;
}
export function host(v: unknown): string {
  check(
    typeof v === "string" &&
      v.length <= 253 &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v) &&
      !/(^|\.)(localhost|internal|local|lan|home|arpa|onion)$/.test(v),
    400,
    "Invalid hostname",
  );
  return v;
}
export function destination(v: unknown) {
  check(
    typeof v === "string" &&
      v.length <= 2048 &&
      /^https:\/\//.test(v) &&
      !/[\s\\@\x00-\x1f\x7f]|%40/i.test(v) &&
      URL.canParse(v),
    400,
    "Expected a public HTTPS URL",
  );
  const u = new URL(v);
  host(u.hostname);
  check(
    !u.username && !u.password && !u.port && u.href.length <= 2048,
    400,
    "Invalid destination",
  );
  return u;
}
export function origin(v: string) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(v))
    check(destination(v).origin === v, 500, "Invalid origin configuration");
  return v;
}
export function bearer(req: Request) {
  const key = req.headers
    .get("Authorization")
    ?.match(/^Bearer ([!-~]{24,256})$/)?.[1];
  check(key, 401, "API key required");
  return key;
}
const bytes = new TextEncoder();
const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
export async function digest(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", bytes.encode(value)));
}
export async function sign(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, bytes.encode(value)));
}
export async function authorize(req: Request, expected?: string) {
  const key = bearer(req);
  check(expected && expected.length >= 24, 503, "Missing API configuration");
  const a = await digest(key),
    b = await digest(expected);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  check(!diff, 401, "Invalid API key");
}
export function token() {
  return crypto.randomUUID().replaceAll("-", "");
}
export async function assets(req: Request, env: Env) {
  const url = new URL(req.url);
  if (
    ["/login", "/setup", "/demo", "/dashboard", "/access"].includes(
      url.pathname,
    )
  )
    url.pathname = "/";
  const response = await env.ASSETS.fetch(url.href);
  const headers = new Headers(response.headers);
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  );
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, { status: response.status, headers });
}
