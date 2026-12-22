import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { call as cli } from "../bin/client.mjs";
import worker from "../src/index.ts";
import { deliver } from "../src/hooks.ts";
import { database, client, dashboard } from "./db.mjs";
function fixture() {
  const env = {
    DB: database(),
    API_TOKEN: "test-key-for-local-requests-only",
    APP_ORIGIN: "https://app.example",
    TRACK_ORIGIN: "https://go.example",
    SITE_HOSTS: "site.example",
  };
  return { env, call: client(worker, env, env.API_TOKEN) };
}
const data = {
  ref: "r",
  campaign: "pilot",
  links: [{ url: "https://one.example/a" }, { url: "https://two.example/b" }],
};
const msg = "/v1/messages/r";
test("the API reference prepare example returns the documented links and state", async (t) => {
  const reference = readFileSync(
    new URL("../docs/api.md", import.meta.url),
    "utf8",
  );
  const samples = [...reference.matchAll(/```json\n([\s\S]*?)\n```/g)].map(
    (match) => JSON.parse(match[1]),
  );
  const input = samples.find((sample) => sample.links?.[0]?.url);
  const expected = samples.find((sample) => sample.state === "preview");
  assert.ok(
    input && expected,
    "Include a prepare request and response in docs/api.md",
  );
  const { env, call } = fixture();
  env.SITE_HOSTS = "studio.example";
  t.mock.method(Date, "now", () => expected.created);
  const prepared = await call("/v1/prepare", "POST", input);
  const token = new URL(prepared.links[0]).pathname
    .split("/")
    .pop()
    .split("-")[0];
  const documented = new URL(expected.links[0]).pathname
    .split("/")
    .pop()
    .split("-")[0];
  assert.match(prepared.pixel, /^https:\/\/go\.example\/p\/[a-f0-9]{32}\.gif$/);
  assert.deepEqual(prepared, {
    ...expected,
    pixel: prepared.pixel,
    links: expected.links.map((link) => link.replaceAll(documented, token)),
  });
});

test("capacity migration backfills existing tenants and follows inserts and deletes", () => {
  const db = new DatabaseSync(":memory:");
  const migrate = (file) =>
    db.exec(
      readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );
  migrate("0001_meter.sql");
  const insert = db.prepare(
    "INSERT INTO messages(id,tenant,ref,campaign,mode,arm,origin,links,created) VALUES(?,?,?,'x','full','full','https://go.example','[]',1)",
  );
  insert.run("a", "one", "a");
  insert.run("b", "one", "b");
  insert.run("c", "two", "c");
  migrate("0002_sessions.sql");
  migrate("0003_retained.sql");
  const counts = () =>
    db
      .prepare("SELECT total FROM retained_messages ORDER BY tenant")
      .all()
      .map((row) => row.total);
  assert.deepEqual(counts(), [2, 1]);
  db.exec("DELETE FROM messages WHERE tenant='one'");
  insert.run("d", "two", "d");
  assert.deepEqual(counts(), [0, 2]);
  db.close();
});

test("a recording failure cannot break a resolved redirect or report a successful site event", async (t) => {
  const { env, call } = fixture();
  const log = t.mock.method(console, "error", () => {});
  const prepared = await call("/v1/prepare", "POST", {
    ...data,
    links: [data.links[0], { url: "https://site.example/page", direct: true }],
  });
  await call(msg + "/sent", "POST", {});
  env.DB.prepare(
    "CREATE TRIGGER reject_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'write failed'); END",
  ).run();
  const res = await call(prepared.links[0], "GET", undefined, 302);
  assert.equal(res.headers.get("location"), data.links[0].url);
  assert.equal(
    (await call(prepared.pixel)).headers.get("content-type"),
    "image/gif",
  );
  const code = new URL(prepared.links[1]).searchParams.get("om");
  await call(
    env.TRACK_ORIGIN + "/site/" + code,
    "POST",
    { event: "visit" },
    500,
    { Origin: "https://site.example" },
  );
  assert.deepEqual(
    log.mock.calls
      .filter(
        ({ arguments: args }) => args[0] === "Tracking event write failed",
      )
      .map(({ arguments: args }) => args[1]),
    ["click", "open"],
  );
  assert.deepEqual((await call(msg)).events, []);
});

test("configuration errors and unsupported API methods have actionable status codes", async () => {
  const { env, call } = fixture();
  for (const path of ["/v1/stats", "/v1/setup"])
    await call(path, "POST", {}, 405);
  await call("/v1/prepare", "GET", undefined, 405);
  env.WEBHOOK_URL = "https://events.example/receive";
  await call("/v1/setup", "GET", undefined, 503);
  env.WEBHOOK_SECRET = "s".repeat(32);
  assert.equal((await call("/v1/setup")).webhook, true);
  const { fetchPage, credentials } = dashboard(worker, env);
  for (const broken of ["{", "null", "[null]"]) {
    env.DASHBOARD_USERS = broken;
    assert.equal(
      (await fetchPage("/auth/login", "POST", credentials)).status,
      503,
    );
  }
});

test("CLI and MCP retain the HTTP status when an upstream response isn't JSON", async (t) => {
  const saved = { ...process.env };
  t.after(() => {
    for (const k of ["METER_URL", "METER_TOKEN"])
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("<html>Unavailable</html>", { status: 502 }),
  );
  process.env.METER_TOKEN = "local-cli-example-token-only";
  process.env.METER_URL = "https://api.example/v1";
  await assert.rejects(cli("stats", {}), /API origin/);
  process.env.METER_URL = "https://api.example";
  await assert.rejects(cli("stats", {}), /HTTP 502: expected a JSON response/);
});

test("authentication, input boundary and retry conflicts", async () => {
  const { env, call } = fixture();
  await client(worker, env, "x".repeat(30))("/v1/stats", "GET", undefined, 401);
  await call("https://other.example/v1/setup", "GET", undefined, 404);
  for (const url of [
    "http://some.example",
    "https://127.0.0.1",
    "https://[::1]",
    "https://192.168.0.1",
    "https://user:pass@site.example",
    "javascript:void(0)",
    "https://x.local",
    "https://one.example:8080",
    "https://site.example/?om=abc",
  ]) {
    await call("/v1/prepare", "POST", { ...data, links: [{ url }] }, 400);
  }
  await call("/v1/prepare", "POST", { ...data, body: "text" }, 400);
  await call(
    "/v1/prepare",
    "POST",
    { ...data, links: [{ url: "https://other.example/", direct: true }] },
    400,
  );
  await call("/v1/prepare", "POST", data);
  await call("/v1/prepare", "POST", { ...data, campaign: "other" }, 409);
});
test("no preview pollution, immutable destinations, unique signals, monotonic outcomes and deletion", async () => {
  const { env, call } = fixture();
  const m = await call("/v1/prepare", "POST", data);
  assert.deepEqual(await call("/v1/prepare", "POST", data), m);
  await call(m.pixel);
  await call(m.links[0], "GET", undefined, 302);
  assert.equal((await call(msg)).events.length, 0);
  await call(msg + "/reply", "POST", { positive: true }, 409);
  const sent = await call(msg + "/sent", "POST", {});
  assert.deepEqual(await call(msg + "/sent", "POST", {}), sent);
  await call(m.pixel.replace("go.", "app."), "GET", undefined, 404);
  await call(m.pixel, "HEAD");
  await call(m.pixel, "GET", undefined, 200, {
    "User-Agent": "Example Scanner",
  });
  await call(m.links[0], "GET", undefined, 302, { Purpose: "prefetch" });
  let stats = await call("/v1/stats");
  assert.equal(stats.groups[0].opens + stats.groups[0].clicks, 0);
  for (const link of m.links) {
    const res = await call(
      link + "?url=https://other.example",
      "GET",
      undefined,
      302,
    );
    assert.equal(
      res.headers.get("Location"),
      data.links[m.links.indexOf(link)].url,
    );
    await call(m.pixel);
  }
  for (const positive of [false, true, false, true])
    await call(msg + "/reply", "POST", { positive });
  stats = await call("/v1/stats?days=7&campaign=pilot");
  assert.deepEqual(stats.groups, [
    {
      campaign: "pilot",
      variant: "normal",
      sent: 1,
      opens: 1,
      clicks: 1,
      suspected: 2,
      openEligible: 1,
      clickEligible: 1,
      siteEligible: 0,
      conversions: 0,
      siteRate: null,
      openRate: 1,
      clickRate: 1,
      suspectedOpens: 1,
      suspectedClicks: 1,
      suspectedVisits: 0,
      replies: 1,
      positive: 1,
      positiveRate: 1,
      visits: 0,
    },
  ]);
  assert.equal((await call(msg)).events.length, 6);
  assert.equal((await call("/v1/stats?campaign=other")).recent.length, 0);
  await call(msg, "DELETE");
  await call(m.pixel, "GET", undefined, 404);
  assert.equal(env.DB.prepare("SELECT COUNT(*) n FROM events").first("n"), 0);
});
test("direct website reports require enrollment, origin and explicit event", async () => {
  const { env, call } = fixture();
  const m = await call("/v1/prepare", "POST", {
    ...data,
    links: [{ url: "https://site.example/page", direct: true }],
  });
  const code = new URL(m.links[0]).searchParams.get("om");
  const site = "https://go.example/site/" + code;
  const headers = { Origin: "https://site.example" };
  await call("https://go.example/c/" + code, "GET", undefined, 404);
  await call(site, "POST", { event: "visit" }, 403);
  await call(site, "OPTIONS", undefined, 204, headers);
  await call(site, "POST", { event: "unknown" }, 400, headers);
  for (const origin of ["https://site.example", "https://other.example"]) {
    const res = await worker.fetch(
      new Request(site, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ event: "unknown" }),
      }),
      env,
      {},
    );
    const enrolled = origin === headers.Origin;
    assert.equal(res.status, enrolled ? 400 : 403);
    assert.equal(
      res.headers.get("Access-Control-Allow-Origin"),
      enrolled ? origin : null,
    );
  }
  await call(msg + "/sent", "POST");
  await call(site, "POST", { event: "visit" }, 204, headers);
  await call(site, "POST", { event: "conversion" }, 204, headers);
  await call(site, "POST", { event: "conversion" }, 204, headers);
  const stats = (await call("/v1/stats")).groups[0];
  assert.deepEqual(
    [stats.siteEligible, stats.visits, stats.conversions, stats.siteRate],
    [1, 1, 1, 1],
  );
});
test("stable prospect assignment, actual sends, controls and normal mode", async () => {
  const { call } = fixture();
  const counts = new Map();
  for (let i = 0; i < 60; i++) {
    const prospect = "p" + i;
    const prepare = (ref) =>
      call("/v1/prepare", "POST", {
        ...data,
        ref,
        prospect,
        mode: "experiment",
      });
    const m = await prepare("a" + i);
    assert.equal((await prepare("b" + i)).arm, m.arm);
    assert.equal(!!m.pixel, m.arm !== "none");
    assert.equal(m.links[0] === data.links[0].url, m.arm !== "full");
    const path = "/v1/messages/a" + i;
    await call(path + "/sent", "POST", {});
    if (!counts.has(m.arm))
      await call(path + "/reply", "POST", { positive: true });
    counts.set(m.arm, (counts.get(m.arm) || 0) + 1);
  }
  assert.equal(counts.size, 3);
  const normal = await call("/v1/prepare", "POST", data);
  assert.equal(normal.arm, "full");
  const stats = await call("/v1/stats");
  assert.equal(stats.previews, 61);
  for (const row of stats.groups) {
    assert.equal(row.sent, counts.get(row.variant));
    assert.equal(row.openEligible, row.variant === "none" ? 0 : row.sent);
    assert.equal(row.clickEligible, row.variant === "full" ? row.sent : 0);
    assert.equal(row.openRate, row.openEligible ? 0 : null);
    assert.equal(row.clickRate, row.clickEligible ? 0 : null);
    assert.equal(row.positive, 1);
    assert.ok(Math.abs(row.positiveRate - 1 / row.sent) < 1e-6);
  }
});
test("webhook signs exact bytes and refuses redirects and IP targets", async (t) => {
  const secret = "x".repeat(40);
  const send = (url) => deliver({ url, secret }, { ref: "a" });
  const stub = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.redirect, "manual");
    assert.equal(
      init.headers["meter-signature"],
      "v1=" +
        createHmac("sha256", secret)
          .update(init.headers["meter-time"] + "." + init.body)
          .digest("hex"),
    );
    return Response.redirect("https://other.example");
  });
  await assert.rejects(send("https://127.0.0.1"));
  await assert.rejects(send("https://events.example"), /rejected/);
  assert.equal(stub.mock.callCount(), 1);
});

test("notifications follow confirmed transitions and exclude preview activity", async (t) => {
  const { env, call } = fixture();
  env.WEBHOOK_URL = "https://events.example/receive";
  env.WEBHOOK_SECRET = "s".repeat(40);
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push([url, JSON.parse(init.body)]);
    return new Response(null, { status: 204 });
  });
  const m = await call("/v1/prepare", "POST", data);
  await call(m.pixel);
  assert.equal(sent.length, 0);
  for (let i = 0; i < 2; i++) {
    await call(msg + "/sent", "POST", {});
    await call(msg + "/reply", "POST", { positive: true });
  }
  await call(m.links[1], "GET", undefined, 302, { "User-Agent": "Proxy" });
  assert.deepEqual(
    sent.map(([, v]) => v.kind),
    ["sent", "reply", "positive", "click"],
  );
  assert.equal(sent.at(-1)[1].link, 1);
  assert.equal(sent.at(-1)[1].suspected, true);
  for (const [url, v] of sent) {
    assert.equal(url, env.WEBHOOK_URL);
    assert.deepEqual(Object.keys(v).sort(), [
      "at",
      "campaign",
      "id",
      "kind",
      "link",
      "ref",
      "suspected",
    ]);
  }
});

test("eligible rates count unique instrumented sends and separate direct traffic and bots", async () => {
  const { call } = fixture();
  const direct = { url: "https://site.example/page", direct: true };
  const send = async (ref, mode, links = data.links) => {
    const m = await call("/v1/prepare", "POST", { ...data, ref, mode, links });
    await call("/v1/messages/" + ref + "/sent", "POST", {});
    return m;
  };
  await send("control", "none");
  const empty = (await call("/v1/stats")).groups[0];
  assert.equal(empty.openRate, null);
  assert.equal(empty.clickRate, null);
  await call("/v1/messages/control/reply", "POST", { positive: true });
  const pixel = await send("pixel", "pixel");
  await send("nolinks", "full", []);
  const site = await send("direct", "full", [direct]);
  const sitePath =
    "https://go.example/site/" + new URL(site.links[0]).searchParams.get("om");
  const origin = { Origin: "https://site.example" };
  await call(sitePath, "POST", { event: "visit" }, 204, origin);
  await call(sitePath, "POST", { event: "visit" }, 204, {
    ...origin,
    "User-Agent": "Scanner",
  });
  const onlyDirect = (await call("/v1/stats")).groups[0];
  assert.equal(onlyDirect.clickEligible, 0);
  assert.equal(onlyDirect.clickRate, null);
  assert.equal(onlyDirect.siteRate, 1);
  assert.equal(onlyDirect.openRate, 0);
  const mixed = await send("mixed", "full", [direct, ...data.links]);
  await call(
    "https://go.example/site/" + new URL(mixed.links[0]).searchParams.get("om"),
    "POST",
    { event: "conversion" },
    204,
    { ...origin, "User-Agent": "scanner" },
  );
  const automated = await send("bot", "full");
  await call("/v1/prepare", "POST", data);
  await call(automated.pixel, "GET", undefined, 200, {
    "User-Agent": "Scanner",
  });
  await call(automated.links[0], "GET", undefined, 302, {
    Purpose: "prefetch",
  });
  await call(pixel.pixel);
  for (const link of mixed.links.slice(1)) {
    await call(link, "GET", undefined, 302);
    await call(mixed.pixel);
  }
  const { groups, series } = await call("/v1/stats?campaign=pilot");
  for (const row of [groups[0], series[0]]) {
    assert.deepEqual([row.sent, row.positiveRate], [6, 0.166667]);
    assert.deepEqual(
      [row.siteEligible, row.conversions, row.siteRate],
      [2, 0, 0.5],
    );
    assert.deepEqual([row.openEligible, row.opens, row.openRate], [5, 2, 0.4]);
    assert.deepEqual(
      [row.clickEligible, row.clicks, row.clickRate],
      [2, 1, 0.5],
    );
    assert.deepEqual(
      [
        row.visits,
        row.suspected,
        row.suspectedOpens,
        row.suspectedClicks,
        row.suspectedVisits,
      ],
      [1, 4, 1, 1, 2],
    );
  }
});
test("standalone rejects requests for an unconfigured tracker", async () => {
  const { call } = fixture();
  await call("/v1/prepare", "POST", data, 403, {
    "Meter-Host": "other.example",
  });
  await call("/v1/prepare", "POST", data, 200, { "Meter-Host": "go.example" });
});

test("browser sessions require same-origin UI requests and revoke on logout, expiry or rotation", async () => {
  const { env } = fixture();
  const { fetchPage, account, credentials } = dashboard(worker, env);
  const login = (data = credentials, headers = {}) =>
    fetchPage("/auth/login", "POST", data, headers);
  assert.equal(
    (await login({ ...credentials, password: env.API_TOKEN })).status,
    401,
  );
  assert.equal(
    (await login(credentials, { Origin: "https://other.example" })).status,
    403,
  );
  const response = await login();
  assert.equal(response.status, 200);
  const cookie = response.headers.get("Set-Cookie");
  for (const flag of [
    "__Host-meter=",
    "SameSite=Strict",
    "HttpOnly",
    "Max-Age=28800",
    "Secure",
    "Path=/",
  ])
    assert.ok(cookie.includes(flag));
  const Cookie = cookie.split(";")[0];
  const setup = (headers = {}) =>
    fetchPage("/v1/setup", "GET", undefined, { Cookie, ...headers });
  assert.equal((await setup()).status, 200);
  assert.equal((await setup({ "X-Meter-UI": "" })).status, 401);
  assert.equal((await setup({ Authorization: "Bearer bad" })).status, 401);
  assert.equal(
    (await setup({ Origin: "https://elsewhere.example" })).status,
    403,
  );
  assert.equal(
    (await fetchPage("/v1/messages/r", "DELETE", undefined, { Cookie })).status,
    403,
  );
  env.DASHBOARD_USERS = JSON.stringify([{ ...account, hash: "f".repeat(64) }]);
  assert.equal((await setup()).status, 401);
  env.DASHBOARD_USERS = JSON.stringify([account]);
  const logout = await fetchPage("/auth/logout", "POST", undefined, { Cookie });
  assert.match(logout.headers.get("Set-Cookie"), /Max-Age=0/);
  assert.equal((await setup()).status, 401);
  const second = (await login()).headers.get("Set-Cookie").split(";")[0];
  env.DB.prepare("UPDATE browser_sessions SET expires=0").run();
  assert.equal((await setup({ Cookie: second })).status, 401);
  env.DASHBOARD_USERS = JSON.stringify([
    { ...account, salt: "outreach-meter-local-example-001" },
  ]);
  assert.equal((await login()).status, 503);
});
test("sign-in attempts are bounded and the limit expires", async () => {
  const { env } = fixture();
  const { fetchPage, credentials } = dashboard(worker, env);
  const login = () => fetchPage("/auth/login", "POST", credentials);
  await login();
  env.DB.prepare("UPDATE login_attempts SET count=20").run();
  assert.equal((await login()).status, 429);
  env.DB.prepare("UPDATE login_attempts SET expires=0").run();
  assert.equal((await login()).status, 200);
});
