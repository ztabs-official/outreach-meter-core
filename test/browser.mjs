import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { call } from "../bin/client.mjs";
const base = "http://127.0.0.1:" + Number(process.env.METER_TEST_PORT || 8787);
process.env.METER_URL = base;
process.env.METER_TOKEN = "synthetic-local-only-change-me-987654321";
const headers = { Authorization: "Bearer " + process.env.METER_TOKEN };
const ref = "browser_" + Date.now();
const control = ref + "_control",
  direct = ref + "_direct",
  redirect = ref + "_redirect";
const b = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" },
);
const errors = [];
await mkdir("artifacts", { recursive: true });
try {
  const m = await call("prepare", { campaign: ref, ref });
  await call("sent", { ref });
  assert.equal(new URL(m.pixel).origin, base);
  await fetch(m.pixel);
  await call("reply", { ref, positive: true });
  await call("prepare", { ref: control, campaign: ref, mode: "none" });
  const site = await call("prepare", {
    ref: direct,
    campaign: ref,
    links: [{ url: "https://studio.example/guide", direct: true }],
  });
  const tracked = await call("prepare", {
    ref: redirect,
    campaign: ref,
    links: [{ url: "https://guide.example/brief" }],
  });
  for (const id of [control, direct, redirect]) await call("sent", { ref: id });
  const om = new URL(site.links[0]).searchParams.get("om");
  const converted = await fetch(base + "/site/" + om, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://studio.example",
      "User-Agent": "Example browser",
    },
    body: JSON.stringify({ event: "conversion" }),
  });
  assert.equal(converted.status, 204);
  assert.equal(new URL(tracked.links[0]).origin, base);
  await fetch(tracked.links[0], { redirect: "manual" });
  await fetch(tracked.links[0], {
    redirect: "manual",
    headers: { "User-Agent": "Scanner" },
  });
  for (const [device, width, height] of [
    ["desktop", 1440, 960],
    ["mobile", 390, 844],
  ]) {
    const page = await b.newPage({
      viewport: { width, height },
      isMobile: width < 500,
      hasTouch: width < 500,
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => errors.push(e.message));
    // Console errors include CSP violations. The deliberate 401 is expected.
    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        !msg.text().startsWith("Failed to load resource")
      )
        errors.push(msg.text());
    });
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === base
        ? route.continue()
        : route.abort(),
    );
    const click = (label) =>
      page.getByRole("button", { name: label, exact: true }).click();
    // One navigation for every width: a header bar on desktop, a tab bar on phones.
    const tab = (label) => click(label);
    const capture = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      await page.screenshot({
        path: "artifacts/" + device + "-" + name + ".png",
      });
    };
    await page.goto(base);
    await page.locator("#login-form").waitFor();
    assert.equal(await page.title(), "Sign in | Outreach Meter");
    assert.equal(await page.locator(".pitch, .mast").count(), 0);
    await page.goto(base + "/setup");
    await page.locator("#login-form").waitFor();
    await page.getByText("Forgot password?").click();
    await page.getByText("Need access?").waitFor();
    await page.getByText("Return to sign in").click();
    await capture("login");
    assert.equal(await page.locator("#key").count(), 0);
    await page.fill("#email", "demo@example.test");
    await page.fill("#password", "incorrect");
    await click("Show password");
    assert.equal(await page.locator("#password").getAttribute("type"), "text");
    await click("Sign in");
    await page.getByText("Email or password is incorrect.").waitFor();
    await page.fill("#password", "local-preview");
    await click("Sign in");
    await page.locator('select[name="campaign"]').waitFor();
    await page.goto(base);
    await page.waitForURL(base + "/dashboard");
    await page.reload();
    await page.locator('select[name="campaign"]').selectOption(ref);
    await page
      .getByRole("heading", { name: ref.replaceAll("_", " ") })
      .waitFor();
    await capture("live");
    // No-link, control and direct-only sends must not inflate the click denominator.
    const tiles = page.locator(".metrics .kpi");
    assert.ok(
      await tiles.evaluateAll(
        (cards) =>
          cards.length === 4 && cards.every((card) => card.clientHeight < 240),
      ),
    );
    assert.deepEqual(await tiles.locator("dt").allTextContents(), [
      "Open rate",
      "Click rate",
      "Site activity rate",
      "Confirmed sends",
    ]);
    assert.deepEqual(await tiles.locator(".kpi-value").allTextContents(), [
      "33.3%",
      "100.0%",
      "100.0%",
      "4",
    ]);
    assert.deepEqual(
      (await tiles.locator(".kpi-cap").allTextContents()).slice(0, 3),
      ["1 of 3 pixel sends", "1 of 1 redirect send", "1 of 1 direct-link send"],
    );
    await page
      .getByText("Site activity on 1 send · 1 with a conversion")
      .waitFor();
    await page
      .getByRole("heading", { name: "Possible opens by send date" })
      .waitFor();
    await page.getByRole("radio", { name: "Clicks", exact: true }).check();
    await page
      .getByRole("heading", { name: "Possible clicks by send date" })
      .waitFor();
    await page
      .getByRole("radio", { name: "Site activity", exact: true })
      .check();
    await page
      .getByRole("heading", { name: "Site activity by send date" })
      .waitFor();
    assert.ok(
      await page.locator(".legend").evaluate((el) => el.clientHeight < 100),
    );
    await page.getByRole("radio", { name: "Opens", exact: true }).check();
    await page
      .locator(".signals")
      .getByText(/0 opens · 1 click ·/)
      .waitFor();
    await page.locator(".event").first().click();
    const detail = page.getByRole("dialog");
    await detail.waitFor();
    assert.ok(
      (await detail.getByRole("heading").first().innerText()).startsWith(ref),
    );
    await detail.getByText("Marked sent").waitFor();
    await capture("detail");
    await click("Close");
    await tab("Tracker setup");
    await page.getByText("Connect your agent").waitFor();
    await capture("setup");
    await click("Sign out");
    await page.waitForURL(base + "/login");
    assert.equal(
      (await page.context().cookies()).filter((c) =>
        c.name.startsWith("meter_"),
      ).length,
      0,
    );
    await page.goto(base + "/dashboard");
    await page.waitForURL(base + "/login?expired");
    await page.locator("#login-form").waitFor();
    let requests = 0;
    page.on("request", (r) => {
      if (/^\/(auth|v1)\//.test(new URL(r.url()).pathname)) requests++;
    });
    await page.goto(base + "/demo");
    await page.locator(".metrics").waitFor();
    await page.mouse.move(1, 1);
    await capture("demo");
    await page.getByRole("radio", { name: "7 days" }).check();
    await page.locator(".bar").nth(6).waitFor();
    assert.equal(await page.locator(".bar").count(), 7);
    // The chart is one tab stop; arrow keys move between days.
    await page.locator('.bar[tabindex="0"]').focus();
    const before = await page.locator("#readout").innerText();
    await page.keyboard.press("ArrowLeft");
    assert.notEqual(await page.locator("#readout").innerText(), before);
    assert.equal(
      await page.evaluate(() => document.activeElement.dataset.i),
      "5",
    );
    await click("Show data table");
    assert.equal(await page.locator("#chart-table tbody tr").count(), 7);
    await tab("Experiments");
    await page
      .locator(".trial table")
      .first()
      .getByText("No tracking", { exact: true })
      .waitFor();
    assert.ok(
      await page
        .locator(".trial .scroll")
        .first()
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await capture("experiment");
    await tab("Activity");
    await page.locator('input[name="kind"][value="suspected"]').check();
    await page.locator(".event.is-sus").first().waitFor();
    assert.equal(await page.locator(".event:not(.is-sus)").count(), 0);
    await capture("activity");
    assert.equal(requests, 0);
    await click("Exit demo");
    await page.waitForURL(base + "/");
    await page.locator("#login-form").waitFor();
    await page.close();
    console.log(
      device,
      "verified sign-in, campaign detail, setup, demo, filters, chart keyboard, experiment and activity",
    );
  }
  // Empty workspace view, using a stubbed empty report for a deterministic check.
  const page = await b.newPage({ viewport: { width: 1440, height: 960 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === "/v1/stats")
      return route.fulfill({
        json: { groups: [], series: [], recent: [], previews: 2 },
      });
    return route.continue();
  });
  await page.goto(base + "/login");
  assert.equal(await page.getByText("Local preview").count(), 0);
  await page.fill("#email", "demo@example.test");
  await page.fill("#password", "local-preview");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: "No confirmed sends in the last 14 days" })
    .waitFor();
  await page.getByText("2 pending previews across all dates").waitFor();
  await page.getByRole("button", { name: "Set up tracker" }).waitFor();
  await page.screenshot({ path: "artifacts/desktop-empty.png" });
  await page.close();
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  for (const id of [ref, control, direct, redirect])
    await fetch(base + "/v1/messages/" + id, { headers, method: "DELETE" });
}
