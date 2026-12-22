import {
  type Scope,
  check,
  ref,
  destination,
  sign,
  token,
  json,
  handle,
  input,
  Problem,
} from "./common.ts";
import { analytics } from "./analytics.ts";
import { notify } from "./hooks.ts";

type Link = { url: string; direct: boolean };
type Message = {
  id: string;
  tenant: string;
  ref: string;
  campaign: string;
  prospect: string | null;
  origin: string;
  links: string;
  mode: string;
  arm: string;
  pixel: string | null;
  click: string | null;
  created: number;
  sent: number | null;
  replied: number | null;
  positive: number | null;
};
const linksOf = (m: Message): Link[] => JSON.parse(m.links);
function view(m: Message) {
  const links = linksOf(m).map(({ url, direct }, i) => {
    if (!m.click) return url;
    const code = m.click + "-" + i;
    if (!direct) return m.origin + "/c/" + code;
    const u = new URL(url);
    u.searchParams.set("om", code);
    return u.href;
  });
  return {
    ref: m.ref,
    campaign: m.campaign,
    arm: m.arm,
    mode: m.mode,
    links,
    pixel: m.pixel ? m.origin + "/p/" + m.pixel + ".gif" : null,
    state: m.sent ? "sent" : "preview",
    created: m.created,
    sent: m.sent,
    replied: m.replied,
    positive: m.positive,
  };
}
async function prepare(req: Request, db: D1Database, s: Scope) {
  const data = await input(req, [
    "ref",
    "campaign",
    "prospect",
    "links",
    "mode",
  ]);
  const key = ref(data.ref),
    campaign = ref(data.campaign);
  const mode = data.mode === undefined ? "full" : data.mode;
  check(
    mode === "full" ||
      mode === "none" ||
      mode === "pixel" ||
      mode === "experiment",
    400,
    "Invalid tracking mode",
  );
  const prospect = data.prospect === undefined ? null : ref(data.prospect);
  let arm: string = mode;
  if (mode === "experiment") {
    check(prospect, 400, "Experiment requires prospect");
    const seed = await db
      .prepare("SELECT secret FROM experiment_seed")
      .first<string>("secret");
    check(seed, 500, "Missing experiment seed");
    const h = await sign(seed, JSON.stringify([s.tenant, campaign, prospect]));
    arm = ["none", "pixel", "full"][parseInt(h.slice(0, 12), 16) % 3];
  }
  const list = data.links === undefined ? [] : data.links;
  check(
    Array.isArray(list) && list.length <= 10,
    400,
    "Expected up to ten links",
  );
  const links = JSON.stringify(
    list.map((item) => {
      check(
        item &&
          typeof item === "object" &&
          Object.keys(item).every((k) => k === "url" || k === "direct") &&
          (item.direct === undefined || typeof item.direct === "boolean"),
        400,
        "Invalid link",
      );
      const u = destination(item.url);
      check(!u.searchParams.has("om"), 400, "Reserved parameter om");
      if (item.direct)
        check(s.sites.includes(u.hostname), 400, "Site is not configured");
      return { url: u.href, direct: item.direct === true };
    }),
  );
  // Quota and the uniqueness check run in the same SQLite write statement.
  await db
    .prepare(
      `INSERT INTO messages (id,tenant,ref,campaign,prospect,mode,arm,origin,links,pixel,click,created)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE COALESCE((SELECT total FROM retained_messages WHERE tenant=?), 0) < ?
 ON CONFLICT(tenant,ref) DO NOTHING`,
    )
    .bind(
      token(),
      s.tenant,
      key,
      campaign,
      prospect,
      mode,
      arm,
      s.origin,
      links,
      arm === "none" ? null : token(),
      arm === "full" && list.length ? token() : null,
      Date.now(),
      s.tenant,
      s.limit,
    )
    .run();
  const m = await lookup(db, s.tenant, key);
  check(m, 429, "Message capacity reached");
  check(
    m.campaign === campaign &&
      m.prospect === prospect &&
      m.mode === mode &&
      m.links === links &&
      m.origin === s.origin,
    409,
    "Reference already used for different input or tracker",
  );
  return json(view(m));
}
function lookup(db: D1Database, tenant: string, key: string) {
  return db
    .prepare("SELECT * FROM messages WHERE tenant=? AND ref=?")
    .bind(tenant, key)
    .first<Message>();
}
export async function api(
  req: Request,
  db: D1Database,
  s: Scope,
  ctx: ExecutionContext,
) {
  const u = new URL(req.url),
    path = u.pathname;
  if (req.method === "GET" && path === "/v1/setup")
    return json({
      workspace: s.tenant,
      tracker: s.origin,
      sites: s.sites,
      limit: s.limit,
      webhook: !!s.hook,
    });
  if (req.method === "GET" && path === "/v1/stats")
    return analytics(db, s.tenant, u.searchParams);
  if (req.method === "POST" && path === "/v1/prepare")
    return prepare(req, db, s);
  if (["/v1/setup", "/v1/stats", "/v1/prepare"].includes(path))
    throw new Problem(405, "Unsupported method");
  const match = path.match(
    /^\/v1\/messages\/([a-zA-Z0-9_-]{1,80})(?:\/(sent|reply))?$/,
  );
  check(match, 404, "Unknown route");
  const [, key, op] = match;
  const m = await lookup(db, s.tenant, key);
  check(m, 404, "Unknown reference");
  if (!op && req.method === "DELETE") {
    await db
      .prepare("DELETE FROM messages WHERE tenant=? AND id=?")
      .bind(s.tenant, m.id)
      .run();
    return json({ deleted: key });
  }
  if (!op && req.method === "GET") {
    const offset = Number(u.searchParams.get("offset") ?? 0);
    check(Number.isSafeInteger(offset) && offset >= 0);
    const { results } = await db
      .prepare(
        "SELECT id,kind,at,suspected,link FROM events WHERE message=? ORDER BY at DESC,id DESC LIMIT 100 OFFSET ?",
      )
      .bind(m.id, offset)
      .all();
    return json({ ...view(m), events: results });
  }
  check(op && req.method === "POST", 405, "Unsupported method");
  const at = Date.now();
  if (op === "sent") {
    if (req.body) await input(req, []);
    const change = await db
      .prepare("UPDATE messages SET sent=? WHERE id=? AND sent IS NULL")
      .bind(at, m.id)
      .run();
    if (change.meta.changes)
      notify(ctx, s, key, m.campaign, m.id + "-sent", "sent", at);
  } else {
    check(m.sent, 409, "Mark sent before recording a reply");
    const { positive } = await input(req, ["positive"]);
    check(typeof positive === "boolean", 400, "Specify positive as a boolean");
    const change = await db
      .prepare("UPDATE messages SET replied=? WHERE id=? AND replied IS NULL")
      .bind(at, m.id)
      .run();
    if (change.meta.changes)
      notify(ctx, s, key, m.campaign, m.id + "-reply", "reply", at);
    if (positive) {
      const upgrade = await db
        .prepare(
          "UPDATE messages SET positive=? WHERE id=? AND positive IS NULL",
        )
        .bind(at, m.id)
        .run();
      if (upgrade.meta.changes)
        notify(ctx, s, key, m.campaign, m.id + "-positive", "positive", at);
    }
  }
  const updated = await lookup(db, s.tenant, key);
  check(updated && updated.id === m.id, 409, "Message removed");
  return json(view(updated));
}

const pixel = Uint8Array.from(
  atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
  (c) => c.charCodeAt(0),
);
export async function track(
  req: Request,
  db: D1Database,
  s: Scope,
  ctx: ExecutionContext,
) {
  const url = new URL(req.url);
  const p = url.pathname.match(/^\/p\/([a-f0-9]{32})\.gif$/);
  const c = url.pathname.match(/^\/(c|site)\/([a-f0-9]{32})-([0-9])$/);
  const site = c?.[1] === "site";
  check(url.origin === s.origin && (p || c), 404, "Unknown tracker");
  const m = await db
    .prepare(
      `SELECT * FROM messages WHERE tenant=? AND origin=? AND ${p ? "pixel" : "click"}=?`,
    )
    .bind(s.tenant, s.origin, p ? p[1] : c![2])
    .first<Message>();
  check(m, 404, "Unknown tracker");
  const link = c ? Number(c[3]) : null;
  const dest = link === null ? null : linksOf(m)[link];
  check(p || (dest && dest.direct === site), 404, "Unknown tracker");
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  });
  if (site && dest) {
    const source = destination(dest.url);
    check(
      s.sites.includes(source.hostname) &&
        req.headers.get("Origin") === source.origin,
      403,
      "Unrecognized site",
    );
    headers.set("Access-Control-Allow-Origin", source.origin);
    headers.set("Access-Control-Allow-Methods", "POST");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    // Only an enrolled and verified origin may read validation errors.
    const response = await handle(async () => {
      check(req.method === "POST", 405, "POST required");
      const data = await input(req, ["event"]);
      check(
        data.event === "visit" || data.event === "conversion",
        400,
        "Unknown event",
      );
      if (m.sent) await record(m, data.event);
      return new Response(null, { status: 204 });
    });
    headers.forEach((value, key) => response.headers.set(key, value));
    return response;
  }
  check(req.method === "GET" || req.method === "HEAD", 405, "GET required");
  if (m.sent && req.method !== "HEAD") await record(m, p ? "open" : "click");

  async function record(message: Message, kind: string) {
    const ua = req.headers.get("User-Agent") || "";
    const suspected =
      !ua ||
      /bot|proxy|crawler|scanner|preview|spider|curl|wget|headless|barracuda|proofpoint|safelinks/i.test(
        ua,
      ) ||
      /prefetch|preview/i.test(
        (req.headers.get("Purpose") || "") +
          (req.headers.get("Sec-Purpose") || ""),
      );
    const id = token(),
      at = Date.now();
    // A valid destination should still open when an analytics write fails.
    try {
      await db
        .prepare(
          "INSERT INTO events(id,message,at,kind,suspected,link) VALUES(?,?,?,?,?,?)",
        )
        .bind(id, message.id, at, kind, +suspected, link)
        .run();
    } catch (error) {
      if (site) throw error;
      console.error("Tracking event write failed", kind, id);
      return;
    }
    notify(
      ctx,
      s,
      message.ref,
      message.campaign,
      id,
      kind,
      at,
      suspected,
      link,
    );
  }
  if (p) {
    headers.set("Content-Type", "image/gif");
    return new Response(req.method === "HEAD" ? null : pixel, { headers });
  }
  if (!dest) throw new Problem(404, "Unknown destination");
  headers.set("Location", destination(dest.url).href);
  return new Response(null, { status: 302, headers });
}
