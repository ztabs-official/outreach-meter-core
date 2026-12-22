// Exercise the local Worker without sending mail or following a redirect.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { call } from "../bin/client.mjs";

const base = new URL(process.env.METER_URL || "http://127.0.0.1:8787");
assert.equal(base.hostname, "127.0.0.1", "This example runs on loopback only");
const campaign = "check_" + randomUUID().slice(0, 8);
const ref = randomUUID();
const links = [
  { url: "https://guide.example/proposal" },
  { url: "https://guide.example/calendar" },
];
const prepared = await call("prepare", { ref, campaign, links });
assert.equal(prepared.state, "preview");
console.log("Local campaign", campaign, "reference", ref);
const request = async (url) => {
  assert.equal(
    new URL(url).origin,
    base.origin,
    "Use the local tracking origin",
  );
  return fetch(url, {
    headers: { "User-Agent": "Local example" },
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
};
await (await request(prepared.pixel)).arrayBuffer();
assert.deepEqual((await call("activity", { ref })).events, []);

// This confirmation is simulated. In a real integration, wait for acceptance.
await call("sent", { ref });
const image = await request(prepared.pixel);
assert.equal(image.headers.get("content-type"), "image/gif");
await image.arrayBuffer();
for (const [index, link] of prepared.links.entries()) {
  const redirect = await request(link);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("location"), links[index].url);
  await redirect.body?.cancel();
}
const events = (await call("activity", { ref })).events;
assert.deepEqual(events.map((e) => e.kind).sort(), ["click", "click", "open"]);
const [rates] = (await call("stats", { campaign })).groups;
assert.equal(rates.openRate, 1);
assert.equal(rates.clickRate, 1);
console.log("Two links clicked in one email. Open rate 100%, click rate 100%.");
console.log(`node bin/meter.mjs activity '${JSON.stringify({ ref })}'`);
console.log(`node bin/meter.mjs stats '${JSON.stringify({ campaign })}'`);
console.log("To remove this local example, run");
console.log(
  `curl -fsS -X DELETE -H "Authorization: Bearer $METER_TOKEN" ${base.origin}/v1/messages/${ref}`,
);
