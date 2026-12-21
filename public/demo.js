// Synthetic demo data, generated in the browser on request.
// No network requests, no storage. Aggregation mirrors GET /v1/stats.
const campaigns = [
  "Partner_research",
  "Studio_intros",
  "Founder_interviews",
  "Field_notes",
];
const DAY = 86400000;
const SPAN = 90;
const tracker = "https://go.example";
export const date = (ms) => new Date(ms).toISOString().slice(0, 10);

let cache = new Map();

// Small deterministic PRNG so a given UTC day always yields the same sends.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const token = (r) =>
  Array.from({ length: 32 }, () => Math.floor(r() * 16).toString(16)).join("");

// Per-campaign behaviour. Experiment arms share outcome rates on purpose:
// the demo must not suggest that tracking changes replies.
const profile = [
  { base: 13, reply: 0.17, positive: 0.56, open: 0.5, click: 0.34, direct: 0 },
  {
    base: 10,
    reply: 0.13,
    positive: 0.52,
    open: 0.56,
    click: 0.3,
    direct: 0.45,
  },
  { base: 7, reply: 0.2, positive: 0.6, open: 0.47, click: 0.26, direct: 0.15 },
  {
    base: 5,
    reply: 0.11,
    positive: 0.48,
    open: 0.58,
    click: 0.38,
    direct: 0.6,
  },
];

function day(n, dn, now) {
  const r = random(dn * 7919 + n * 104729 + 17);
  const p = profile[n];
  const weekday = new Date(dn * DAY).getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  const count = Math.round(
    p.base *
      (weekend ? 0.3 : 1) *
      (0.72 + r() * 0.56) *
      (1 + 0.18 * Math.sin(dn / 9)),
  );
  const list = [];
  for (let k = 0; k < count; k++) {
    const r = random(dn * 131071 + n * 8191 + k * 524287 + 3);
    const ref = "demo_" + n + "_" + dn.toString(36) + "_" + k;
    const experiment = n === 0;
    const arm = experiment
      ? ["none", "pixel", "full"][Math.floor(r() * 3)]
      : n === 2 && r() < 0.1
        ? "none"
        : "full";
    const mode = experiment ? "experiment" : arm;
    const links = [];
    if (arm !== "none" || r() < 0.5) {
      if (r() < p.direct)
        links.push({
          url: "https://studio.example/guide",
          direct: arm === "full",
        });
      if (!links.length || r() < 0.55)
        links.push({ url: "https://guide.example/brief", direct: false });
      if (r() < 0.25)
        links.push({ url: "https://guide.example/notes", direct: false });
    }
    const created = dn * DAY + (7 + r() * 9) * 3600000;
    const at = created + (5 + r() * 50) * 60000;
    const m = {
      ref,
      campaign: campaigns[n],
      mode,
      arm,
      links,
      pixel: arm === "none" ? null : token(r),
      click: arm === "full" && links.length ? token(r) : null,
      created,
      sent: at <= now - 60000 ? at : null,
      replied: null,
      positive: null,
      events: [],
    };
    if (m.sent) outcomes(m, r, p, now);
    list.push(m);
  }
  return list;
}

function outcomes(m, r, p, now) {
  const add = (kind, at, suspected, link = null) => {
    if (at <= now)
      m.events.push({
        id: m.ref + "_" + m.events.length,
        kind,
        at: Math.round(at),
        suspected: +suspected,
        link,
      });
  };
  const minutes = (a, b) => (a + r() * (b - a)) * 60000;
  let opened = null;
  if (m.pixel) {
    if (r() < 0.14) add("open", m.sent + minutes(0.5, 4), true);
    if (r() < p.open) {
      opened = m.sent + minutes(6, 60 * 20);
      add("open", opened, false);
      if (r() < 0.3) add("open", opened + minutes(60, 60 * 30), false);
    }
  }
  if (m.click) {
    const redirect = m.links.findIndex((l) => !l.direct);
    const direct = m.links.findIndex((l) => l.direct);
    if (redirect >= 0) {
      if (r() < 0.07) add("click", m.sent + minutes(0.3, 3), true, redirect);
      if (r() < (opened ? p.click : 0.06))
        add("click", (opened || m.sent) + minutes(1, 90), false, redirect);
    }
    if (direct >= 0) {
      if (r() < 0.04) add("visit", m.sent + minutes(0.5, 5), true, direct);
      if (r() < 0.2) {
        const visit = (opened || m.sent) + minutes(2, 180);
        add("visit", visit, false, direct);
        if (r() < 0.3) add("conversion", visit + minutes(1, 25), false, direct);
      }
    }
  }
  if (r() < p.reply) {
    const replied = m.sent + minutes(35, 60 * 52);
    if (replied <= now) {
      m.replied = Math.round(replied);
      if (r() < p.positive) {
        const positive = replied + (r() < 0.3 ? minutes(20, 180) : 0);
        if (positive <= now) m.positive = Math.round(positive);
      }
    }
  }
  m.events.sort((a, b) => b.at - a.at);
}

const metrics = () => ({
  sent: 0,
  replies: 0,
  positive: 0,
  openEligible: 0,
  clickEligible: 0,
  siteEligible: 0,
  conversions: 0,
  opens: 0,
  clicks: 0,
  visits: 0,
  suspected: 0,
  suspectedOpens: 0,
  suspectedClicks: 0,
  suspectedVisits: 0,
});
function count(target, m) {
  const human = (kinds) =>
    m.events.some((e) => !e.suspected && kinds.includes(e.kind));
  const suspect = (kinds) =>
    m.events.filter((e) => e.suspected && kinds.includes(e.kind)).length;
  target.sent++;
  target.replies += +!!m.replied;
  target.positive += +!!m.positive;
  target.openEligible += +!!m.pixel;
  target.clickEligible += +!!(m.click && m.links.some((l) => !l.direct));
  target.siteEligible += +!!(m.click && m.links.some((l) => l.direct));
  target.opens += +human(["open"]);
  target.clicks += +human(["click"]);
  target.visits += +human(["visit", "conversion"]);
  target.conversions += +human(["conversion"]);
  target.suspected += m.events.filter((e) => e.suspected).length;
  target.suspectedOpens += suspect(["open"]);
  target.suspectedClicks += suspect(["click"]);
  target.suspectedVisits += suspect(["visit", "conversion"]);
}
const ratio = (a, b) => (b ? Math.round((a / b) * 1e6) / 1e6 : null);
function rates(row) {
  return {
    ...row,
    positiveRate: ratio(row.positive, row.sent),
    openRate: ratio(row.opens, row.openEligible),
    clickRate: ratio(row.clicks, row.clickEligible),
    siteRate: ratio(row.visits, row.siteEligible),
  };
}

export function sample(filter, days) {
  const now = Date.now();
  const today = Math.floor(now / DAY);
  const since = days ? (today - days + 1) * DAY : 0;
  const all = [];
  for (let i = SPAN - 1; i >= 0; i--)
    campaigns.forEach((_, n) => all.push(...day(n, today - i, now)));
  // A few drafts that were prepared but never confirmed.
  campaigns.forEach((campaign, n) => {
    const r = random(today * 31 + n);
    for (let k = 0; k < (n % 2) + 1; k++)
      all.push({
        ref: "draft_" + n + "_" + k,
        campaign,
        mode: "full",
        arm: "full",
        links: [{ url: "https://guide.example/brief", direct: false }],
        pixel: token(r),
        click: token(r),
        created: now - (2 + k * 5) * DAY,
        sent: null,
        replied: null,
        positive: null,
        events: [],
      });
  });
  cache = new Map(all.map((m) => [m.ref, m]));
  const chosen = all.filter((m) => !filter || m.campaign === filter);
  const cohort = chosen.filter((m) => m.sent !== null && m.sent >= since);
  const groups = new Map(),
    series = new Map(),
    latest = new Map();
  for (const m of cohort) {
    const variant = m.mode === "experiment" ? m.arm : "normal";
    const key = m.campaign + "\n" + variant;
    if (!groups.has(key))
      groups.set(key, { campaign: m.campaign, variant, ...metrics() });
    count(groups.get(key), m);
    latest.set(key, Math.max(latest.get(key) || 0, m.sent));
    const d = date(m.sent);
    if (!series.has(d)) series.set(d, { day: d, ...metrics() });
    count(series.get(d), m);
  }
  const recent = [];
  for (const m of cohort) {
    for (const e of m.events)
      recent.push({
        ref: m.ref,
        campaign: m.campaign,
        kind: e.kind,
        at: e.at,
        suspected: e.suspected,
        link: e.link,
      });
    if (m.replied)
      recent.push({
        ref: m.ref,
        campaign: m.campaign,
        kind: "reply",
        at: m.replied,
        suspected: 0,
        link: null,
      });
    if (m.positive)
      recent.push({
        ref: m.ref,
        campaign: m.campaign,
        kind: "positive",
        at: m.positive,
        suspected: 0,
        link: null,
      });
  }
  return {
    groups: [...groups.entries()]
      .sort((a, b) => latest.get(b[0]) - latest.get(a[0]))
      .map(([, g]) => rates(g)),
    series: [...series.values()]
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .map(rates),
    recent: recent.sort((a, b) => b.at - a.at).slice(0, 100),
    previews: chosen.filter((m) => m.sent === null).length,
  };
}

// Mirrors GET /v1/messages/{ref} for a reference from the latest sample.
export function message(ref) {
  const m = cache.get(ref);
  if (!m) return null;
  return {
    ref: m.ref,
    campaign: m.campaign,
    arm: m.arm,
    mode: m.mode,
    links: m.links.map(({ url, direct }, i) =>
      !m.click
        ? url
        : direct
          ? url + "?om=" + m.click + "-" + i
          : tracker + "/c/" + m.click + "-" + i,
    ),
    pixel: m.pixel ? tracker + "/p/" + m.pixel + ".gif" : null,
    state: m.sent ? "sent" : "preview",
    created: Math.round(m.created),
    sent: m.sent && Math.round(m.sent),
    replied: m.replied,
    positive: m.positive,
    events: m.events.map((e) => ({ ...e })),
  };
}
