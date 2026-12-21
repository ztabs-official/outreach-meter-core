import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
const METER_URL =
  "http://127.0.0.1:" + Number(process.env.METER_TEST_PORT || 8787);
const METER_TOKEN = "synthetic-local-only-change-me-987654321";
const env = { METER_URL, METER_TOKEN };
const headers = { Authorization: "Bearer " + METER_TOKEN };
const cli = (name, input) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      ["bin/meter.mjs", name, JSON.stringify(input)],
      { env },
    ),
  );
const mcp = new Client({ name: "local-smoke", version: "1.0" });
await mcp.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ["bin/mcp.mjs"],
    env,
  }),
);
async function tool(name, args) {
  const res = await mcp.callTool({ name, arguments: args });
  assert.ok(!res.isError, res.content[0].text);
  return JSON.parse(res.content[0].text);
}
const campaign = "smoke_" + Date.now();
const body = {
  campaign,
  ref: campaign,
  links: [
    { url: "https://first.example/brief" },
    { url: "https://second.example/page" },
  ],
};
const id = { ref: campaign };
const url = METER_URL + "/v1/messages/" + campaign;
try {
  assert.equal((await fetch(METER_URL + "/v1/stats")).status, 401);
  assert.equal((await mcp.listTools()).tools.length, 5);
  const prepared = cli("prepare", body);
  assert.deepEqual(await tool("prepare", body), prepared);
  assert.equal(new URL(prepared.pixel).origin, METER_URL);
  assert.equal((await fetch(prepared.pixel)).status, 200);
  assert.equal(cli("activity", id).events.length, 0);
  const sent = await tool("sent", id);
  assert.deepEqual(cli("sent", id), sent);
  for (const link of prepared.links) {
    assert.equal(new URL(link).origin, METER_URL);
    const r = await fetch(link + "?to=https://bad.example", {
      redirect: "manual",
    });
    assert.equal(
      r.headers.get("Location"),
      body.links[prepared.links.indexOf(link)].url,
    );
  }
  await fetch(prepared.pixel);
  await fetch(prepared.pixel, { headers: { "User-Agent": "Scanner" } });
  assert.equal((await tool("activity", id)).events.length, 4);
  cli("reply", { ...id, positive: false });
  await tool("reply", { ...id, positive: true });
  const stats = await tool("stats", { campaign });
  assert.deepEqual(cli("stats", { campaign }), stats);
  assert.deepEqual(stats.groups[0], {
    campaign,
    variant: "normal",
    sent: 1,
    opens: 1,
    clicks: 1,
    visits: 0,
    suspected: 1,
    openEligible: 1,
    clickEligible: 1,
    siteEligible: 0,
    conversions: 0,
    siteRate: null,
    openRate: 1,
    clickRate: 1,
    suspectedOpens: 1,
    suspectedClicks: 0,
    suspectedVisits: 0,
    replies: 1,
    positive: 1,
    positiveRate: 1,
  });
  console.log(
    "Local Worker + D1 passed. All five CLI commands and MCP tools agree.",
    stats.groups[0],
  );
} finally {
  await mcp.close();
  const result = await fetch(url, { method: "DELETE", headers });
  assert.ok([200, 404].includes(result.status));
}
