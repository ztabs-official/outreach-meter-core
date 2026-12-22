import { publicPage } from "./site.js";
import { sample, date, message as demoMessage } from "./demo.js";

const app = document.querySelector("#app"),
  alertBox = document.querySelector('[role="alert"]');
const dialog = document.querySelector("dialog");
const details = document.querySelector("#details");
let trackerPanel;
export function registerTrackerPanel(mount) {
  trackerPanel = mount;
}

const DAY = 86400000;
const TABS = ["Overview", "Experiments", "Activity", "Tracker setup"];
let demo = false,
  setup,
  report,
  campaign = "",
  days = 14,
  tab = "Overview",
  kind = "",
  metric = "opens",
  sort = { key: "openRate", dir: -1 },
  tableOpen = false,
  choices = [],
  version = 0,
  bins = [],
  barIndex = -1,
  drawnWidth = 0,
  lastTrigger = null;

// Markup helpers. Every interpolated value passes through esc().
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const icon = (name, size = 16) =>
  `<svg width="${size}" height="${size}" aria-hidden="true"><use href="/vendor/icons.svg#${name}"></use></svg>`;
const strokes = {
  back: "M9.5 3.5 5 8l4.5 4.5",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  eye: "M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z",
  ban: "M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8ZM3.6 3.6l8.8 8.8",
  globe:
    "M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8ZM2 8h12M8 1.8c1.7 1.7 2.5 3.8 2.5 6.2S9.7 12.5 8 14.2C6.3 12.5 5.5 10.4 5.5 8S6.3 3.5 8 1.8Z",
  info: "M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8ZM8 7.3v3.9M8 4.9v.1",
  alert: "M8 2.2 14.3 13H1.7ZM8 6.5v3M8 11.2v.1",
  lock: "M4.8 7V5.2a3.2 3.2 0 0 1 6.4 0V7M3.5 7h9v6.5h-9z",
  check: "M3.2 8.6l3 3 6.6-7.2",
  caret: "M3.5 6l4.5 4.5L12.5 6",
  clock: "M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8ZM8 4.6V8l2.4 1.6",
  file: "M4 1.8h5l3 3v9.4H4ZM9 1.8v3h3",
  key: "M10.2 1.8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM7.4 8.6 1.8 14.2M3.4 12.6l1.6 1.6M5 11l1.4 1.4",
  shield: "M8 1.8 2.8 3.7v4.1c0 3 2.1 5.3 5.2 6.4 3.1-1.1 5.2-3.4 5.2-6.4V3.7Z",
};
export const glyph = (name, size = 16) =>
  `<svg class="stroke" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="${strokes[name]}"/></svg>`;
const mark =
  '<svg class="mark" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#22302c"/><path d="M6.5 19a7.5 7.5 0 0 1 15 0" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2.2" stroke-linecap="round"/><path d="M6.5 19a7.5 7.5 0 0 1 10.4-6.9" fill="none" stroke="#5fe0a8" stroke-width="2.2" stroke-linecap="round"/><path d="M14 19l4.4-5.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="19" r="2" fill="#fff"/></svg>';
const brand = `<a class="brand" href="/" aria-label="Outreach Meter home">${mark}<span class="word">Outreach</span> <b>Meter</b></a>`;

// Numbers and time. Days and clock times are UTC, matching the API.
const number = (n) => Number(n || 0).toLocaleString("en-US");
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + "%" : "—");
const countLabel = (n, label) => number(n) + " " + label + (n === 1 ? "" : "s");
const plural = (n, one, many) => number(n) + " " + (n === 1 ? one : many);
const name = (s) => String(s).replaceAll("_", " ");
const utc = (options) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
const shortDay = utc({ month: "short", day: "numeric" });
const weekDay = utc({ weekday: "short", month: "short", day: "numeric" });
const fullDay = utc({
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});
const clock = (ms) => new Date(ms).toISOString().slice(11, 16);
const stamp = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
const iso = (ms) => new Date(ms).toISOString();
const today = () => date(Date.now());
function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  if (s < 86400 * 45) return Math.floor(s / 86400) + " d ago";
  return shortDay.format(ms);
}
function span(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60);
  if (h < 48) return h + " h " + (m % 60) + " min";
  return Math.floor(h / 24) + " d " + (h % 24) + " h";
}
const dayLabel = (from, to) =>
  from === to
    ? weekDay.format(Date.parse(from))
    : shortDay.format(Date.parse(from)) +
      " – " +
      shortDay.format(Date.parse(to));

const metrics = [
  "sent",
  "opens",
  "clicks",
  "conversions",
  "siteEligible",
  "suspected",
  "visits",
  "openEligible",
  "clickEligible",
  "suspectedOpens",
  "suspectedClicks",
  "suspectedVisits",
];
function total(rows) {
  return Object.fromEntries(
    metrics.map((k) => [k, rows.reduce((n, r) => n + (Number(r[k]) || 0), 0)]),
  );
}
const ARMS = {
  none: "No tracking",
  pixel: "Pixel only",
  full: "Pixel + links",
};
const VARIANTS = { normal: "Standard sends", ...ARMS };
const KINDS = {
  open: ["Possible open", "Possible opens", () => icon("envelope-open")],
  click: ["Possible click", "Possible clicks", () => icon("cursor-arrow-rays")],
  visit: ["Site visit", "Site visits", () => glyph("globe")],
  conversion: ["Conversion", "Conversions", () => icon("bolt")],
  reply: [
    "Agent-reported reply",
    "Replies (agent)",
    () => icon("arrow-uturn-left"),
  ],
  positive: [
    "Agent-reported positive reply",
    "Positive replies (agent)",
    () => icon("check-circle"),
  ],
};
const SERIES = {
  opens: {
    label: "Opens",
    title: "Possible opens by send date",
    unit: "pixel sends",
    total: (b) => b.openEligible,
    parts: (b) => [
      [
        b.opens,
        "open",
        "Possible opens",
        (n) => plural(n, "possible open", "possible opens"),
      ],
      [
        b.openEligible - b.opens,
        "rest",
        "No possible open",
        (n) => number(n) + " without a possible open",
      ],
    ],
    suspect: (b) =>
      plural(b.suspectedOpens, "suspected open event", "suspected open events"),
  },
  clicks: {
    label: "Clicks",
    title: "Possible clicks by send date",
    unit: "redirect sends",
    total: (b) => b.clickEligible,
    parts: (b) => [
      [
        b.clicks,
        "click",
        "Possible clicks",
        (n) => plural(n, "possible click", "possible clicks"),
      ],
      [
        b.clickEligible - b.clicks,
        "rest",
        "No possible click",
        (n) => number(n) + " without a possible click",
      ],
    ],
    suspect: (b) =>
      plural(
        b.suspectedClicks,
        "suspected click event",
        "suspected click events",
      ),
  },
  site: {
    label: "Site activity",
    title: "Site activity by send date",
    unit: "direct-link sends",
    total: (b) => b.siteEligible,
    parts: (b) => [
      [
        b.visits,
        "site",
        "Visit or conversion",
        (n) => number(n) + " with site activity",
      ],
      [
        b.siteEligible - b.visits,
        "rest",
        "No site activity",
        (n) => number(n) + " without site activity",
      ],
    ],
    suspect: (b) =>
      plural(
        b.suspectedVisits,
        "suspected site event",
        "suspected site events",
      ),
  },
};

function api(path, method, body, headers) {
  return request("/v1/" + path, method, body, headers);
}
async function request(path, method = "GET", body, headers = {}) {
  const res = await fetch(path, {
    method,
    body: JSON.stringify(body),
    headers: {
      ...headers,
      "X-Meter-UI": "1",
      "Content-Type": "application/json",
    },
    redirect: "error",
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw Error("Unexpected response from the server (" + res.status + ").");
  }
  if (res.status === 402 && document.body.dataset.account) {
    location.replace("/account");
    throw Error(data.error);
  }
  if (res.status === 401 && path.startsWith("/v1/")) {
    location.replace("/login?expired");
    throw Error("Please sign in again.");
  }
  if (!res.ok)
    throw Error(data?.error || "Request failed (" + res.status + ").");
  return data;
}
function error(e) {
  const text = document.createElement("span");
  text.textContent = e?.message || "Something went wrong.";
  alertBox.innerHTML = glyph("alert");
  alertBox.append(text);
  alertBox.hidden = false;
}

const tabIcons = {
  Overview: icon("chart-bar", 17),
  Experiments: icon("beaker", 17),
  Activity: icon("signal", 17),
  "Tracker setup": icon("cog-6-tooth", 17),
};
function header() {
  const nav = TABS.map(
    (t) =>
      `<button type="button" class="tab" data-action="tab:${t}"${t === tab ? ' aria-current="page"' : ""}>${tabIcons[t]}<span>${t}</span></button>`,
  ).join("");
  const who = demo
    ? '<span class="ws is-demo"><span class="ws-dot"></span><span class="ws-name"><span class="long">Synthetic demo</span><span class="short">Demo</span></span></span>'
    : document.body.dataset.account
    ? '<a class="ws" href="/account">Account<span class="long"> and billing</span></a>'
    : `<span class="ws"><span class="ws-dot"></span><span class="ws-label">Workspace</span><span class="ws-name">${esc(setup.workspace)}</span></span>`;
  return `<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="top-in">${brand}
 <nav class="tabs" aria-label="Dashboard">${nav}</nav>
 <div class="who">${who}<button type="button" class="btn signout" data-action="logout">${icon("arrow-right-start-on-rectangle")}<span class="signout-label">${demo ? "Exit demo" : "Sign out"}</span></button></div>
</div></header>${
    demo
      ? `<div class="demo-strip"><p>${glyph("info")}<span><b>Synthetic demo.</b> Generated in this browser from made-up sends. No data requests are made and nothing is stored.</span></p></div>`
      : ""
  }`;
}
function filters() {
  const windows = [
    [7, "7 days"],
    [14, "14 days"],
    [30, "30 days"],
    [0, "All time"],
  ];
  const list = [...choices];
  if (campaign && !list.includes(campaign)) list.push(campaign);
  return `<div class="filters" role="group" aria-label="Filters">
 <fieldset class="seg"><legend class="sr">Send window</legend>${windows
   .map(
     ([v, label]) =>
       `<label class="seg-opt"><input type="radio" name="days" value="${v}"${v === days ? " checked" : ""}><span>${label}</span></label>`,
   )
   .join("")}</fieldset>
 <div class="field-select">${icon("funnel")}<select name="campaign" aria-label="Campaign"><option value="">All campaigns</option>${list
   .map(
     (c) =>
       `<option value="${esc(c)}"${c === campaign ? " selected" : ""}>${esc(name(c))}</option>`,
   )
   .join("")}</select>${icon("chevron-down")}</div>
 <button type="button" class="icon-btn" data-action="refresh">${icon("arrow-path")}<span class="sr">Refresh</span></button>
</div>`;
}
const windowText = () => (days ? `the last ${days} days` : "all time");

function spark(values, cls) {
  const n = values.length,
    max = Math.max(...values) || 1,
    gap = n > 30 ? 0.3 : 0.4;
  const rects = values
    .map((v, i) => {
      const h = v ? Math.max(2, (v / max) * 22) : 1;
      return `<rect class="${i === n - 1 ? cls : ""}" x="${(i + gap / 2).toFixed(2)}" y="${(24 - h).toFixed(2)}" width="${1 - gap}" height="${h.toFixed(2)}"/>`;
    })
    .join("");
  return `<svg class="spark" viewBox="0 0 ${n} 24" preserveAspectRatio="none" aria-hidden="true">${rects}</svg>`;
}
function kpis(t, list) {
  const tile = (label, value, caption, field, swatch, eligible) => {
    const values = list.map((b) =>
      eligible ? (b[eligible] ? b[field] / b[eligible] : 0) : b[field],
    );
    return `<div class="kpi"><dt class="kpi-label"><span class="key ${swatch}"></span>${label}</dt>
      <dd class="kpi-value">${value}</dd><dd class="kpi-cap">${caption}</dd>
      <dd class="kpi-trend">${spark(values, swatch)}</dd></div>`;
  };
  const rateTile = (label, field, eligible, swatch, unit) =>
    tile(
      label,
      pct(t[field], t[eligible]),
      t[eligible]
        ? number(t[field]) + " of " + countLabel(t[eligible], unit)
        : "No " + unit + "s",
      field,
      swatch,
      eligible,
    );
  return `<dl class="metrics" aria-label="Tracking metrics">
    ${rateTile("Open rate", "opens", "openEligible", "open", "pixel send")}
    ${rateTile("Click rate", "clicks", "clickEligible", "click", "redirect send")}
    ${rateTile("Site activity rate", "visits", "siteEligible", "site", "direct-link send")}
    ${tile("Confirmed sends", number(t.sent), plural(report.previews, "pending preview", "pending previews") + " across all dates", "sent", "sent")}
  </dl>`;
}
function signals(t) {
  return `<section class="signals" aria-label="Signals reported separately">
 <div class="signal signal-site"><span class="ic">${glyph("globe")}</span><p><strong>Site activity on ${countLabel(t.visits, "send")} · ${number(t.conversions)} with a conversion</strong>Direct links report visits and conversions separately from redirect clicks.</p></div>
 <div class="signal signal-sus"><span class="ic">${glyph("ban")}</span><p><strong>Suspected automation excluded</strong><span class="counts">${countLabel(t.suspectedOpens, "open")} · ${countLabel(t.suspectedClicks, "click")} · ${countLabel(t.suspectedVisits, "site event")}</span></p></div>
</section>`;
}

// Daily bins, at most 60 columns. Grouped bins keep the same metrics.
function binSeries() {
  const points = report.series;
  const count =
    days ||
    Math.round(
      (Date.parse(points.at(-1).day) - Date.parse(points[0].day)) / DAY,
    ) + 1;
  const end = days ? Date.now() : Date.parse(points.at(-1).day);
  const step = Math.ceil(count / 60);
  const values = new Map(points.map((p) => [p.day, p]));
  const out = [];
  for (let i = count - 1; i >= 0; i -= step) {
    const rows = [];
    for (let j = i; j > i - step && j >= 0; j--) {
      const row = values.get(date(end - j * DAY));
      if (row) rows.push(row);
    }
    out.push({
      from: date(end - i * DAY),
      to: date(end - Math.max(i - step + 1, 0) * DAY),
      ...total(rows),
    });
  }
  return { list: out, step };
}
function niceScale(max) {
  const raw = Math.max(1, max) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((f) => f * mag).find((s) => s >= raw),
  );
  return { step, top: Math.max(step, Math.ceil(max / step) * step) };
}
const px = (v) => Math.round(v * 2) / 2;
function roundTop(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x} ${y + h}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h}Z`;
}
function describe(b) {
  const s = SERIES[metric],
    whole = s.total(b),
    [first, ...rest] = s.parts(b);
  if (!whole) return `${dayLabel(b.from, b.to)}: no ${s.unit}`;
  return `${dayLabel(b.from, b.to)}: ${countLabel(whole, s.unit.replace(/s$/, ""))}, ${first[3](first[0])} (${pct(first[0], whole)}), ${rest.map(([v, , , say]) => say(v)).join(", ")}${s.suspect ? ", " + s.suspect(b) + " excluded" : ""}`;
}
function chartCard({ list, step }) {
  const s = SERIES[metric];
  bins = list;
  if (barIndex >= bins.length) barIndex = -1;
  const legend = s
    .parts(bins[0])
    .map(
      ([, cls, label]) => `<li><span class="key ${cls}"></span>${label}</li>`,
    )
    .join("");
  const head = (cells) =>
    `<tr>${cells.map((c) => `<th scope="col">${c}</th>`).join("")}</tr>`;
  const rows = bins
    .map(
      (b) =>
        `<tr><th scope="row">${dayLabel(b.from, b.to)}</th><td class="num">${number(b.sent)}</td>${trackingCells(b)}</tr>`,
    )
    .join("");
  return `<section class="card chart-card" aria-labelledby="chart-title">
 <div class="card-head"><div><h2 id="chart-title">${s.title}</h2><p class="card-sub">Each column is one UTC send day${step > 1 ? `, grouped by ${step} days` : ""}. Height counts ${s.unit}.</p></div>
 <fieldset class="seg metric-seg"><legend class="sr">Chart metric</legend>${Object.entries(
   SERIES,
 )
   .map(
     ([k, v]) =>
       `<label class="seg-opt"><input type="radio" name="metric" value="${k}"${k === metric ? " checked" : ""}><span>${v.label}</span></label>`,
   )
   .join("")}</fieldset></div>
 <ul class="legend" aria-label="Legend">${legend}</ul>
 <p class="sr" id="chart-help">Use the left and right arrow keys to move between days. The data table below lists every value.</p>
 <div class="plot" id="plot"></div>
 <div class="chart-foot"><p class="readout" id="readout">Hover, tap or focus a column to read its values.</p><button type="button" class="btn ghost small" data-action="table" aria-expanded="${tableOpen}" aria-controls="chart-table">${glyph("file")}${tableOpen ? "Hide" : "Show"} data table</button></div>
 <div class="chart-table" id="chart-table"${tableOpen ? "" : " hidden"}><div class="scroll"><table class="data"><caption>Confirmed sends by UTC send day. Each rate shows unique sends with activity out of eligible sends.</caption><thead>${head(["Day", "Sent", ...trackingColumns.map(([, label]) => label)])}</thead><tbody>${rows}</tbody></table></div></div>
</section>`;
}
function drawChart(animate = false) {
  const plot = document.querySelector("#plot");
  if (!plot || !bins.length) return;
  const W = plot.clientWidth,
    H = plot.clientHeight;
  // Too small to draw honestly (for example mid-resize): keep the last frame.
  if (W < 38 + bins.length * 2 || H < 80) return;
  drawnWidth = W + "x" + H;
  const s = SERIES[metric];
  const { step, top } = niceScale(Math.max(...bins.map(s.total)));
  const left = 38,
    pad = 10,
    bottom = 26,
    ph = H - pad - bottom,
    slot = (W - left) / bins.length,
    bw = Math.max(2, Math.min(24, slot * 0.62)),
    y = (v) => pad + ph - (v / top) * ph;
  let grid = "";
  for (let v = 0; v <= top; v += step) {
    const gy = px(y(v)) + 0.5;
    grid += `<line class="${v ? "" : "base"}" x1="${left}" x2="${W}" y1="${gy}" y2="${gy}"/><text class="ytick" x="${left - 8}" y="${gy + 4}">${number(v)}</text>`;
  }
  const every = Math.max(1, Math.ceil(56 / slot));
  const active = barIndex < 0 ? bins.length - 1 : barIndex;
  let bars = "";
  bins.forEach((b, i) => {
    const x0 = left + slot * i,
      x = px(x0 + (slot - bw) / 2);
    const shown = s.parts(b).filter(([v]) => v > 0);
    let acc = 0,
      marks = "";
    shown.forEach(([v, cls], k) => {
      const yTop = y(acc + v),
        yBottom = y(acc) - (k ? 2 : 0);
      acc += v;
      const h = Math.max(1, yBottom - yTop);
      marks +=
        k === shown.length - 1
          ? `<path class="m-${cls}" d="${roundTop(x, px(yTop), bw, px(h), 4)}"/>`
          : `<rect class="m-${cls}" x="${x}" y="${px(yTop)}" width="${bw}" height="${px(h)}"/>`;
    });
    const label =
      (bins.length - 1 - i) % every === 0
        ? `<text class="xtick" x="${px(x0 + slot / 2)}" y="${H - 6}">${shortDay.format(Date.parse(b.from))}</text>`
        : "";
    bars += `<g class="bar" role="img" data-i="${i}" tabindex="${i === active ? 0 : -1}" aria-label="${esc(describe(b))}"><rect class="hit" x="${px(x0)}" y="${pad}" width="${px(slot)}" height="${ph}"/><g class="marks${animate ? " grow" : ""}">${marks}</g><rect class="ring" x="${px(x0 + 1)}" y="${pad - 3}" width="${Math.max(2, px(slot - 2))}" height="${ph + 6}" rx="6"/></g>${label}`;
  });
  plot.innerHTML = `<svg width="${W}" height="${H}" role="group" aria-labelledby="chart-title" aria-describedby="chart-help"><g class="grid" aria-hidden="true">${grid}</g>${bars}</svg><div class="tip" hidden></div>`;
}
function showTip(bar) {
  const plot = bar.closest(".plot"),
    tip = plot?.querySelector(".tip"),
    b = bins[Number(bar.dataset.i)];
  if (!tip || !b) return;
  const s = SERIES[metric],
    whole = s.total(b),
    [first] = s.parts(b);
  plot.querySelectorAll(".bar.on").forEach((el) => el.classList.remove("on"));
  bar.classList.add("on");
  tip.innerHTML = `<p class="tip-day">${dayLabel(b.from, b.to)}</p>${s
    .parts(b)
    .map(
      ([v, cls, label]) =>
        `<div class="tip-row"><i class="tk ${cls}"></i><b>${number(v)}</b><span>${label}</span></div>`,
    )
    .join(
      "",
    )}<p class="tip-sum">${whole ? `<b>${pct(first[0], whole)}</b> of ${countLabel(whole, s.unit.replace(/s$/, ""))}` : `No ${s.unit}`}</p>${s.suspect ? `<p class="tip-sum">${s.suspect(b)} excluded</p>` : ""}`;
  tip.hidden = false;
  const W = plot.clientWidth,
    box = bar.querySelector(".hit").getBBox(),
    center = box.x + box.width / 2,
    width = tip.offsetWidth;
  const leftSide = center > W / 2;
  const x = leftSide
    ? center - box.width / 2 - width - 6
    : center + box.width / 2 + 6;
  tip.style.setProperty("left", Math.max(0, Math.min(W - width, x)) + "px");
  tip.style.setProperty("top", "4px");
  const readout = document.querySelector("#readout");
  if (readout) readout.textContent = describe(b);
}
function hideTip() {
  const plot = document.querySelector("#plot");
  if (!plot || plot.contains(document.activeElement)) return;
  plot.querySelector(".tip")?.setAttribute("hidden", "");
  plot.querySelectorAll(".bar.on").forEach((el) => el.classList.remove("on"));
}

// Tables
const caret = glyph("caret", 10);
function rows(groups, by) {
  const map = new Map();
  for (const g of groups) {
    const k = g[by];
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(g);
  }
  return [...map].map(([k, list]) => {
    const t = total(list);
    return {
      id: k,
      ...t,
      siteRate: t.siteEligible ? t.visits / t.siteEligible : -1,
      openRate: t.openEligible ? t.opens / t.openEligible : -1,
      clickRate: t.clickEligible ? t.clicks / t.clickEligible : -1,
    };
  });
}
function rateCell(label, value, whole, unit) {
  return `<td class="num" data-label="${label}">${whole ? pct(value, whole) : "—"}<span class="sub">${whole ? number(value) + " of " + number(whole) : "No " + unit}</span></td>`;
}
const trackingColumns = [
  ["openRate", "Open rate"],
  ["clickRate", "Click rate"],
  ["siteRate", "Site activity"],
  ["conversions", "Conversions"],
  ["suspected", "Suspected bots"],
];
function trackingCells(r) {
  return (
    rateCell("Open rate", r.opens, r.openEligible, "pixel sends") +
    rateCell("Click rate", r.clicks, r.clickEligible, "redirects") +
    rateCell("Site activity", r.visits, r.siteEligible, "direct links") +
    `<td class="num" data-label="Conversions">${number(r.conversions)}<span class="sub">sends</span></td>
     <td class="num" data-label="Suspected bots">${number(r.suspected)}<span class="sub">events</span></td>`
  );
}
function dataTable(list, first, cell, sortable = true) {
  const cols = [["id", first], ["sent", "Sent"], ...trackingColumns];
  const th = cols
    .map(([k, label]) => {
      if (!sortable) return `<th role="columnheader" scope="col">${label}</th>`;
      const on = sort.key === k;
      return `<th role="columnheader" scope="col"${on ? ` aria-sort="${sort.dir < 0 ? "descending" : "ascending"}"` : ""}><button type="button" class="sort" data-action="sort:${k}">${label}${caret}</button></th>`;
    })
    .join("");
  const body = list
    .map((r) => {
      return `<tr role="row"><td role="cell">${cell(r)}</td><td role="cell" class="num" data-label="Sent">${number(r.sent)}</td>${trackingCells(r)}</tr>`;
    })
    .join("");
  return `<div class="scroll"><table class="data stacked" role="table"><thead role="rowgroup"><tr role="row">${th}</tr></thead><tbody role="rowgroup">${body}</tbody></table></div>`;
}
function sorted(list) {
  const k = sort.key;
  return list.sort((a, b) => {
    const d =
      k === "id" ? String(a.id).localeCompare(String(b.id)) : a[k] - b[k];
    return (
      d * sort.dir ||
      b.sent - a.sent ||
      String(a.id).localeCompare(String(b.id))
    );
  });
}
function campaignsCard() {
  const list = sorted(rows(report.groups, "campaign"));
  return `<section class="card" aria-labelledby="campaigns-title">
 <div class="card-head"><div><h2 id="campaigns-title">Campaigns</h2><p class="card-sub">${plural(list.length, "campaign", "campaigns")} with confirmed sends in ${windowText()}. Select one to drill down.</p></div></div>
 ${dataTable(list, "Campaign", (r) => `<button type="button" class="cname" data-action="campaign:${esc(r.id)}">${esc(name(r.id))}${icon("arrow-right", 14)}</button>`)}
</section>`;
}
function groupsCard() {
  const order = ["normal", "none", "pixel", "full"];
  const list = rows(report.groups, "variant").sort(
    (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
  );
  const trial = list.some((r) => r.id !== "normal");
  return `<section class="card" aria-labelledby="groups-title">
 <div class="card-head"><div><h2 id="groups-title">Tracking groups</h2><p class="card-sub">Sends in this campaign by tracking group. ${trial ? "Controls have no tracking. Pixel-only sends have no tracked clicks." : "Standard sends combine full, pixel-only and untracked modes."}</p></div>${trial ? `<button type="button" class="btn small" data-action="tab:Experiments">${icon("beaker")}Open experiment</button>` : ""}</div>
 ${dataTable(list, "Group", (r) => `<span>${esc(VARIANTS[r.id] || r.id)}</span>`, false)}
</section>`;
}

// Events
function eventRow(e, withDay) {
  const [label, , draw] = KINDS[e.kind] || [
    name(e.kind),
    "",
    () => glyph("info"),
  ];
  const sus = !!Number(e.suspected);
  const when =
    withDay && date(e.at) !== today()
      ? shortDay.format(e.at) + " " + clock(e.at)
      : clock(e.at);
  return `<li><button type="button" class="event k-${esc(e.kind)}${sus ? " is-sus" : ""}" data-action="detail:${esc(e.ref)}"><span class="ev-icon">${sus ? glyph("ban") : draw()}</span><span class="ev-body"><span class="ev-title">${sus ? `Suspected automation <span class="tag sus">${esc(label.replace("Possible ", ""))}</span>` : esc(label)}</span><span class="ev-meta">${esc(name(e.campaign))} · <code>${esc(e.ref)}</code>${e.link != null ? " · link " + (Number(e.link) + 1) : ""}</span></span><span class="ev-time"><time datetime="${iso(e.at)}">${when}</time><span>${ago(e.at)}</span></span></button></li>`;
}
function recentCard() {
  const events = report.recent.filter(
    (e) => !["positive", "reply"].includes(e.kind),
  );
  const list = events.slice(0, 6);
  return `<section class="card recent" aria-labelledby="recent-title">
 <div class="card-head"><div><h2 id="recent-title">Recent engagement</h2><p class="card-sub">Latest tracking events. Times in UTC.</p></div></div>
 ${list.length ? `<ol class="events">${list.map((e) => eventRow(e, true)).join("")}</ol>` : '<p class="blank"><b>No engagement yet</b>Events appear after a confirmed send.</p>'}
 <div class="card-foot"><span>Latest ${number(list.length)} of ${number(events.length)}</span><button type="button" class="btn ghost small" data-action="tab:Activity">View all activity ${icon("arrow-right")}</button></div>
</section>`;
}
function notes() {
  return `<section class="notes" aria-labelledby="notes-title"><h2 id="notes-title">${glyph("info")}How to read these numbers</h2>
 <div><h3>One count per message</h3><p>Each rate counts a send once, even after repeated events. Site activity uses sends with direct site links.</p></div>
 <div><h3>Opens are possible, not proven</h3><p>Open rates use sends with a pixel. Proxies can load images, and blocked images hide real opens.</p></div>
 <div><h3>Clicks need a redirect</h3><p>Click rates use sends with at least one redirect. Scanners can follow links. Direct links can report separate site activity.</p></div>
 <div><h3>Automation stays out</h3><p>Events matching scanner, proxy or prefetch signals are excluded and counted separately. Neither signal proves a person read your email.</p></div>
</section>`;
}
const emptyArt = `<svg class="empty-art" viewBox="0 0 360 200" aria-hidden="true">${[
  46, 84, 62, 120, 96, 140, 74, 108,
]
  .map(
    (h, i) =>
      `<rect class="ghost-bar" x="${24 + i * 41}" y="${178 - h}" width="22" height="${h}" rx="4"/>`,
  )
  .join("")}<line class="base" x1="10" x2="350" y1="179" y2="179"/></svg>`;
function emptyState() {
  const scope = campaign ? ` for ${name(campaign)}` : "";
  return `<section class="card empty" aria-labelledby="empty-title"><div>
 <p class="eyebrow">Nothing to measure yet</p>
 <h2 id="empty-title">No confirmed sends${esc(scope)} ${days ? `in the last ${days} days` : "yet"}</h2>
 <p>${plural(report.previews, "pending preview", "pending previews")} across all dates. Rates start once a prepared message is marked as sent${days ? ". Try a wider send window" : ""}.</p>
 <ol class="steps">
 <li><div><b>Prepare a preview</b><span>Your agent reserves an opaque reference and gets a pixel and links.</span></div></li>
 <li><div><b>Send from your own mailbox</b><span>Outreach Meter never sends mail or reads your inbox.</span></div></li>
 <li><div><b>Start tracking</b><span>Confirm the send with the same reference. Opens, clicks and site activity will appear here.</span></div></li>
 </ol>
 <div class="actions"><button type="button" class="btn primary" data-action="tab:Tracker setup">${icon("cog-6-tooth")}Set up tracker</button>${days ? '<button type="button" class="btn" data-action="days:0">Show all time</button>' : ""}${demo ? "" : '<button type="button" class="btn" data-action="demo">Explore synthetic demo</button>'}</div>
 </div>${emptyArt}</section>`;
}
function overview(t) {
  if (!t.sent) return emptyState();
  const series = binSeries();
  return `<div class="stack">${kpis(t, series.list)}${signals(t)}<div class="duo">${chartCard(series)}${recentCard()}</div>${campaign ? groupsCard() : campaignsCard()}${notes()}</div>`;
}

// Experiments. Wilson 95% intervals; never declares a winner.
function wilson(k, n) {
  if (!n) return null;
  const z = 1.96,
    z2 = z * z,
    p = k / n,
    d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d,
    h = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
function verdict(arms) {
  const positives = arms.reduce((n, a) => n + a.positive, 0);
  if (arms.some((a) => a.sent < 30) || positives < 10)
    return [
      "warn",
      "Too early to compare",
      "Each group needs at least 30 confirmed sends, and the campaign at least 10 positive replies, before a difference means much.",
    ];
  const ci = arms.map((a) => a.ci);
  const apart = ci.some((a, i) =>
    ci.some((b, j) => i < j && (a[1] < b[0] || b[1] < a[0])),
  );
  return apart
    ? [
        "",
        "Intervals separate",
        "At least two groups have non-overlapping intervals. Confirm equal follow-up time and check repeated sends before acting on it.",
      ]
    : [
        "",
        "No clear difference yet",
        "The intervals overlap, so this data cannot tell the groups apart.",
      ];
}
function trial(c, groups, n) {
  const arms = ["none", "pixel", "full"].map((v) => {
    const g = groups.find((x) => x.campaign === c && x.variant === v) || {};
    const sent = Number(g.sent) || 0,
      positive = Number(g.positive) || 0;
    return { v, sent, positive, ci: wilson(positive, sent) };
  });
  const top = niceScale(
    Math.max(5, ...arms.map((a) => (a.ci ? a.ci[1] * 100 : 0))),
  ).top;
  const at = (f) => ((f * 10000) / top).toFixed(2) + "%";
  const [tone, headline, explain] = verdict(arms);
  const range = (a) =>
    a.ci
      ? `95% ${(a.ci[0] * 100).toFixed(1)}–${(a.ci[1] * 100).toFixed(1)}%`
      : "No sends";
  const forest = arms
    .map(
      (a) =>
        `<div class="forest-row"><span>${ARMS[a.v]}</span><svg height="24"><line class="track" x1="0" x2="100%" y1="12" y2="12"/>${a.ci ? `<line class="ci" x1="${at(a.ci[0])}" x2="${at(a.ci[1])}" y1="12" y2="12"/><circle class="dot" cx="${at(a.positive / a.sent)}" cy="12" r="6"/>` : ""}</svg><span class="num">${pct(a.positive, a.sent)}</span></div>`,
    )
    .join("");
  return `<section class="card trial" aria-labelledby="trial-${n}">
 <div class="card-head"><div><h2 id="trial-${n}">${esc(name(c))}</h2><p class="card-sub">Positive replies per confirmed send, by tracking group</p></div><span class="tag ${tone}">${glyph(tone ? "alert" : "info", 12)}${headline}</span></div>
 <div class="forest" aria-hidden="true"><div class="forest-axis"><span></span><svg><text x="0" y="11" text-anchor="start">0%</text><text x="50%" y="11">${top / 2}%</text><text x="100%" y="11" text-anchor="end">${top}%</text></svg><span></span></div>${forest}</div>
 <div class="scroll"><table class="data"><thead><tr><th scope="col">Group</th><th scope="col">Sent</th><th scope="col">Positive</th><th scope="col">Positive rate</th></tr></thead><tbody>${arms
   .map(
     (a) =>
       `<tr><td>${ARMS[a.v]}</td><td class="num">${number(a.sent)}</td><td class="num strong">${number(a.positive)}</td><td class="num strong">${pct(a.positive, a.sent)}<span class="sub">${range(a)}</span></td></tr>`,
   )
   .join("")}</tbody></table></div>
 <p class="trial-note">${glyph("info")}<span>${explain} Intervals are Wilson 95% and assume independent sends. Repeated sends to one prospect make them look narrower than they are.</span></p>
</section>`;
}
function experiments() {
  const list = report.groups.filter((g) => g.variant !== "normal");
  const names = [...new Set(list.map((g) => g.campaign))];
  const dots = (n) =>
    `<span class="arm-dots">${[0, 1].map((i) => `<i${i < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
  return `<div class="stack">
 <section class="card method" aria-labelledby="method-title"><div><p class="eyebrow">Tracking impact</p><h2 id="method-title">Does tracking change positive replies?</h2>
 <p>Prepare sends with mode <code>experiment</code> and a stable prospect ID. Each prospect stays in one group per campaign. Every confirmed send counts in its group, including untracked controls.</p>
 <p>Your agent can optionally report positive replies from the mailbox. Compare those outcomes per confirmed send after equal follow-up time. Small samples and repeated sends can distort rates, and this dashboard cannot establish cause.</p></div>
 <ol class="arms" aria-label="Groups"><li>${dots(0)}<div><b>${ARMS.none}</b><span>Control. Original links, no pixel.</span></div></li><li>${dots(1)}<div><b>${ARMS.pixel}</b><span>Unique pixel, original links.</span></div></li><li>${dots(2)}<div><b>${ARMS.full}</b><span>Pixel plus redirect or direct links.</span></div></li></ol></section>
 ${
   names.length
     ? names.map((c, i) => trial(c, list, i)).join("")
     : '<section class="card"><p class="blank"><b>No experimental sends in this selection</b>Prepare with mode <code>experiment</code> and a stable prospect ID, or widen the send window.</p></section>'
 }</div>`;
}

// Activity
function activity() {
  const all = report.recent;
  const counts = {};
  for (const e of all) {
    const k = Number(e.suspected) ? "suspected" : e.kind;
    counts[k] = (counts[k] || 0) + 1;
  }
  const options = [
    ["", "All"],
    ...Object.entries(KINDS)
      .filter(
        ([k]) => !["positive", "reply"].includes(k) || counts[k] || kind === k,
      )
      .map(([k, v]) => [k, v[1]]),
    ["suspected", "Suspected automation"],
  ];
  const chips = `<fieldset class="chips"><legend class="sr">Event type</legend>${options
    .map(
      ([v, label]) =>
        `<label class="chip"><input type="radio" name="kind" value="${v}"${v === kind ? " checked" : ""}><span>${label} <b>${number(v ? counts[v] || 0 : all.length)}</b></span></label>`,
    )
    .join("")}</fieldset>`;
  const list = all.filter(
    (e) =>
      !kind ||
      (kind === "suspected"
        ? Number(e.suspected)
        : !Number(e.suspected) && kind === e.kind),
  );
  const byDay = new Map();
  for (const e of list) {
    const d = date(e.at);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(e);
  }
  const timeline = [...byDay]
    .map(
      ([d, items], i) =>
        `<section aria-labelledby="day-${i}"><h3 class="day-head" id="day-${i}">${d === today() ? "Today · " : ""}${fullDay.format(Date.parse(d))}<span>${plural(items.length, "event", "events")}</span></h3><ol class="events">${items.map((e) => eventRow(e, false)).join("")}</ol></section>`,
    )
    .join("");
  return `<section class="card" aria-labelledby="activity-title">
 <div class="card-head"><div><h2 id="activity-title">Latest events</h2><p class="card-sub">Up to 100 recent events and outcomes across selected sends, newest first. Select one to inspect its message.</p></div></div>
 <div class="card-body">${chips}</div>
 ${timeline || '<p class="blank"><b>No matching events among the latest 100</b>Choose another event type or widen the send window.</p>'}
 <div class="card-foot"><span>Times in UTC</span><span>Suspected automation is listed but never counted in rates</span></div>
</section>`;
}

// Tracker setup
const code = (text, label) =>
  `<div class="code"><pre><code>${esc(text)}</code></pre><button type="button" class="btn small copy" data-action="copy">${glyph("copy")}<span class="copy-label">Copy</span><span class="sr"> ${esc(label)}</span></button></div>`;
export async function copyText(text, label, idle = "Copy") {
  try {
    await navigator.clipboard.writeText(text);
    label.textContent = "Copied";
  } catch {
    label.textContent = "Copy failed";
  }
  setTimeout(() => {
    if (label.isConnected) label.textContent = idle;
  }, 1800);
}
function trackerView() {
  const origin = demo ? "https://api.example" : location.origin;
  const facts = [
    ["API origin", origin],
    ["Default tracking origin", setup.tracker],
    ["Direct-link sites", setup.sites.join(", ") || "No sites configured"],
    ["Signed webhook", setup.webhook ? "Configured" : "Off"],
    ["Message capacity", number(setup.limit)],
  ];
  return `<div class="setup">
 <section class="card" aria-labelledby="connect-title"><div class="card-head"><div><h2 id="connect-title">Connect your agent</h2><p class="card-sub">Set METER_URL to the API origin and METER_TOKEN to your agent credential in the local agent environment.</p></div></div>
 <div class="card-body"><dl class="kv">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>${code("METER_URL=" + origin + "\nMETER_TOKEN=<agent credential>", "environment variables")}</div></section>
 <section class="card" aria-labelledby="flow-title"><div class="card-head"><div><h2 id="flow-title">Start tracking a message</h2><p class="card-sub">Agents prepare HTML locally. Mail goes out through your existing mailbox.</p></div></div>
 <div class="card-body"><ol class="steps">
 <li><div><b>Prepare a preview</b><span>Call prepare with an opaque reference and campaign. Experiments also need a stable prospect ID.</span></div></li>
 <li><div><b>Render locally</b><span>Place the pixel and returned links in your HTML locally. Keep addresses and message text out of all requests.</span></div></li>
 <li><div><b>Send from your mailbox</b><span>Outreach Meter never sends mail. Traffic is ignored until the send is confirmed.</span></div></li>
 <li><div><b>Mark it sent</b><span>After a confirmed send, call the sent tool with the same reference.</span></div></li>
 <li><div><b>Review engagement</b><span>Use activity for a single message or stats for campaign rates. Your agent handles reply classification separately.</span></div></li>
 </ol></div></section>
 <div id="tracker-tools"><section class="card" aria-labelledby="cli-title"><div class="card-head"><div><h2 id="cli-title">Prepare a preview</h2><p class="card-sub">Run from the installation directory with the environment above. Nothing is sent.</p></div></div>
 <div class="card-body">${code(`node bin/meter.mjs prepare '{"ref":"note_01","campaign":"pilot","links":[{"url":"https://guide.example/brief"}]}'`, "prepare command")}${code(`node bin/meter.mjs sent '{"ref":"note_01"}'\nnode bin/meter.mjs activity '{"ref":"note_01"}'\nnode bin/meter.mjs stats '{"campaign":"pilot"}'`, "tracking commands")}</div></section></div>
 <section class="card wide" aria-labelledby="privacy-title"><div class="card-head"><div><h2 id="privacy-title">What stays private</h2></div></div>
 <div class="card-body"><ul class="privacy">
 <li>${glyph("shield")}<div><b>No mailbox access</b>The service never needs email credentials, recipient addresses or message bodies.</div></li>
 <li>${glyph("key")}<div><b>Opaque references</b>Keep the mapping to inbox threads in your sending system. Deleting a reference removes its events.</div></li>
 <li>${glyph("lock")}<div><b>Browser access</b>Sign out when you finish on a shared device. Store agent credentials separately in your agent environment.</div></li>
 </ul></div></section>
</div>`;
}

// Message detail dialog
function linkSummary(d) {
  let redirect = 0,
    direct = 0,
    plain = 0;
  for (const u of d.links || []) {
    let url;
    try {
      url = new URL(u);
    } catch {
      plain++;
      continue;
    }
    if (/^\/c\/[a-f0-9]{32}-\d$/.test(url.pathname)) redirect++;
    else if (url.searchParams.has("om")) direct++;
    else plain++;
  }
  const parts = [d.pixel ? "Pixel" : "No pixel"];
  if (redirect) parts.push(plural(redirect, "redirect link", "redirect links"));
  if (direct)
    parts.push(plural(direct, "direct site link", "direct site links"));
  if (plain) parts.push(plural(plain, "untracked link", "untracked links"));
  return parts.join(" · ");
}
function detailHtml(ref, d) {
  const sent = d.sent || null,
    items = [];
  if (d.created)
    items.push({
      kind: "created",
      at: d.created,
      title: "Preview prepared",
      note: "Traffic before confirmation is ignored",
    });
  if (sent) items.push({ kind: "sent", at: sent, title: "Marked sent" });
  for (const e of d.events || []) {
    const sus = !!Number(e.suspected),
      [label] = KINDS[e.kind] || [name(e.kind)];
    items.push({
      kind: e.kind,
      at: e.at,
      sus,
      title: sus
        ? "Suspected automation · " +
          label.replace("Possible ", "").toLowerCase()
        : label,
      note: [
        e.link != null ? "Link " + (Number(e.link) + 1) : "",
        sus ? "Excluded from rates" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  if (d.replied)
    items.push({
      kind: "reply",
      at: d.replied,
      title: "Agent reported a reply",
    });
  if (d.positive)
    items.push({
      kind: "positive",
      at: d.positive,
      title: "Agent marked the reply positive",
    });
  items.sort((a, b) => a.at - b.at);
  const timeline = items
    .map((i) => {
      const note = [
        i.note,
        sent && i.at > sent && i.kind !== "sent"
          ? span(i.at - sent) + " after send"
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `<li class="k-${esc(i.kind)}${i.sus ? " is-sus" : ""}"><span class="dot"></span><div><b>${esc(i.title)}</b>${note ? `<small>${esc(note)}</small>` : ""}</div><time datetime="${iso(i.at)}">${stamp(i.at)}</time></li>`;
    })
    .join("");
  const outcome = d.positive
    ? '<span class="tag good">Positive reply</span>'
    : d.replied
      ? '<span class="tag">Replied</span>'
      : "";
  return `<div class="d-head"><p class="eyebrow">Message reference</p><h2 id="detail">${esc(ref)}</h2>
 <div class="d-tags"><span class="tag ${d.state === "sent" ? "good" : "warn"}">${d.state === "sent" ? "Sent" : "Preview"}</span>${d.campaign ? `<span class="tag">${esc(name(d.campaign))}</span>` : ""}${outcome}${demo ? '<span class="tag warn">Synthetic</span>' : ""}</div></div>
 <dl class="d-facts"><div><dt>Tracking group</dt><dd>${esc(ARMS[d.arm] || "Unknown")}</dd></div><div><dt>Mode</dt><dd>${d.mode === "experiment" ? "Experiment" : d.mode ? "Standard · " + esc(d.mode) : "Unknown"}</dd></div><div><dt>Instrumentation</dt><dd>${esc(linkSummary(d))}</dd></div><div><dt>Sent</dt><dd>${sent ? `<span class="num">${stamp(sent)}</span> UTC` : "Not confirmed"}</dd></div></dl>
 ${timeline ? `<ol class="d-timeline" aria-label="Timeline">${timeline}</ol>` : '<p class="blank">No events recorded.</p>'}
 <p class="d-note">${glyph("info")}<span>Possible opens can come from image proxies and possible clicks from link scanners. Suspected events appear here but are excluded from every rate. Times in UTC.${(d.events || []).length >= 100 ? " Showing the latest 100 events." : ""}</span></p>`;
}
async function openDetail(ref, trigger) {
  const current = version;
  const data = demo
    ? demoMessage(ref) || {
        ref,
        state: "sent",
        events: report.recent.filter((e) => e.ref === ref),
      }
    : await api("messages/" + encodeURIComponent(ref));
  if (current !== version) return;
  details.innerHTML = detailHtml(ref, data);
  lastTrigger = trigger;
  dialog.showModal();
}
dialog.addEventListener("close", () => {
  if (lastTrigger?.isConnected) lastTrigger.focus();
  lastTrigger = null;
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});

// Rendering and state changes
function lede() {
  if (tab === "Overview")
    return campaign
      ? `Campaign drilldown · confirmed sends in ${windowText()}`
      : `Open, click and site activity rates for sends in ${windowText()}`;
  if (tab === "Experiments")
    return `Agent-reported outcomes by tracking group for sends in ${windowText()}`;
  if (tab === "Activity")
    return `Engagement and outcomes for sends in ${windowText()}${campaign ? " · " + name(campaign) : ""}`;
  return "Connect agents, review tracking configuration and prepare previews";
}
function focusKey(el) {
  if (!el || el === app || !app.contains(el)) return null;
  if (el.matches("input[type=radio]"))
    return `input[name="${el.name}"][value="${CSS.escape(el.value)}"]`;
  if (el.matches("select")) return `select[name="${CSS.escape(el.name)}"]`;
  if (el.classList.contains("bar")) return `.bar[data-i="${el.dataset.i}"]`;
  if (el.dataset?.action)
    return `[data-action="${CSS.escape(el.dataset.action)}"]`;
  return null;
}
function render(opts = {}) {
  const restore = opts.focusTitle ? null : focusKey(document.activeElement);
  const y = window.scrollY;
  const t = total(report.groups);
  bins = [];
  const content =
    tab === "Tracker setup"
      ? trackerView()
      : tab === "Experiments"
        ? experiments()
        : tab === "Activity"
          ? activity()
          : overview(t);
  const drill = tab === "Overview" && campaign;
  app.innerHTML =
    header() +
    `<main id="main" class="page" tabindex="-1"><div class="head"><div class="head-main">${drill ? `<button type="button" class="btn ghost crumb" data-action="campaign:">${glyph("back")}All campaigns</button>` : ""}<h1 class="title" id="title" tabindex="-1">${esc(drill ? name(campaign) : tab)}</h1><p class="lede">${esc(lede())}</p></div>${tab === "Tracker setup" ? "" : filters()}</div>${content}</main>`;
  drawChart(opts.animate);
  if (!demo && tab === "Tracker setup" && trackerPanel) {
    const mount = document.querySelector("#tracker-tools");
    trackerPanel(mount, setup, (...args) => {
      if (!mount.isConnected) throw Error("Tracker setup closed");
      return api(...args);
    });
  }
  if (opts.focusTitle) {
    window.scrollTo(0, 0);
    document.querySelector("#title").focus({ preventScroll: true });
  } else {
    window.scrollTo(0, y);
    if (restore) app.querySelector(restore)?.focus({ preventScroll: true });
  }
}
async function refresh(opts = {}) {
  const current = ++version;
  barIndex = -1;
  document.querySelector("#main")?.setAttribute("aria-busy", "true");
  try {
    const data = demo
      ? sample(campaign, days)
      : await api(
          "stats?days=" +
            days +
            (campaign ? "&campaign=" + encodeURIComponent(campaign) : ""),
        );
    if (current !== version) return;
    report = data;
    if (!campaign) choices = [...new Set(report.groups.map((g) => g.campaign))];
    render(opts);
  } finally {
    if (current === version)
      document.querySelector("#main")?.removeAttribute("aria-busy");
  }
}
function reveal(button) {
  const input = document.querySelector("#password");
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  button.setAttribute("aria-pressed", String(show));
  input.focus();
}
async function action(id, el) {
  const split = id.indexOf(":"),
    op = split < 0 ? id : id.slice(0, split),
    value = split < 0 ? "" : id.slice(split + 1);
  if (op === "logout") {
    if (!demo) await request("/auth/logout", "POST");
    return location.replace(demo ? "/" : "/login");
  }
  if (op === "reveal") return reveal(el);
  if (op === "copy") {
    const pre = el.closest(".code")?.querySelector("pre");
    return pre && copyText(pre.textContent, el.querySelector(".copy-label"));
  }
  if (op === "table") {
    tableOpen = !tableOpen;
    return render();
  }
  if (op === "sort") {
    sort =
      sort.key === value
        ? { key: value, dir: -sort.dir }
        : { key: value, dir: value === "id" ? 1 : -1 };
    return render();
  }
  if (op === "detail") return openDetail(value, el);
  if (op === "demo") {
    if (location.pathname !== "/demo") return location.assign("/demo");
    demo = true;
    campaign = "";
    tab = "Overview";
    kind = "";
    setup = {
      workspace: "demo",
      tracker: "https://go.example",
      sites: ["studio.example"],
      limit: 5000,
      webhook: false,
    };
    return refresh({ focusTitle: true, animate: true });
  }
  if (op === "tab") {
    tab = value;
    return refresh({ focusTitle: true, animate: true });
  }
  if (op === "campaign") {
    campaign = value;
    tab = "Overview";
    return refresh({ focusTitle: true, animate: true });
  }
  if (op === "days") {
    days = Number(value);
    return refresh({ animate: true });
  }
  return refresh();
}

app.addEventListener("submit", async (e) => {
  const form = e.target;
  if (form.id !== "login-form") return;
  e.preventDefault();
  const box = form.querySelector("[role=alert]");
  box.hidden = true;
  const credentials = {
    email: form.elements.email.value.trim(),
    password: form.elements.password.value,
  };
  const buttons = form.querySelectorAll("[type=submit]");
  buttons.forEach((b) => (b.disabled = true));
  try {
    await request("/auth/login", "POST", credentials);
    location.replace("/dashboard");
  } catch (err) {
    box.textContent = err.message;
    box.hidden = false;
    buttons.forEach((b) => (b.disabled = false));
    form.elements.password.focus();
  }
});
app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (b) {
    alertBox.hidden = true;
    action(b.dataset.action, b).catch(error);
  }
});
app.addEventListener("change", (e) => {
  const el = e.target;
  if (!el.closest(".filters, .metric-seg, .chips")) return;
  if (el.name === "metric") {
    metric = el.value;
    return render({ animate: true });
  }
  if (el.name === "kind") {
    kind = el.value;
    return render();
  }
  if (el.name === "campaign") campaign = el.value;
  else if (el.name === "days") days = Number(el.value);
  else return;
  alertBox.hidden = true;
  refresh({ animate: true }).catch(error);
});
app.addEventListener("keydown", (e) => {
  const bar = e.target.closest?.(".bar");
  if (!bar) return;
  const list = [...bar.parentNode.querySelectorAll(".bar")];
  let i = list.indexOf(bar);
  if (e.key === "ArrowRight" || e.key === "ArrowDown") i++;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") i--;
  else if (e.key === "Home") i = 0;
  else if (e.key === "End") i = list.length - 1;
  else return;
  e.preventDefault();
  i = Math.max(0, Math.min(list.length - 1, i));
  bar.tabIndex = -1;
  list[i].tabIndex = 0;
  barIndex = i;
  list[i].focus();
});
app.addEventListener("focusin", (e) => {
  const bar = e.target.closest?.(".bar");
  if (bar) {
    barIndex = Number(bar.dataset.i);
    showTip(bar);
  }
});
app.addEventListener("focusout", (e) => {
  if (e.target.closest?.(".bar")) requestAnimationFrame(hideTip);
});
app.addEventListener("pointerover", (e) => {
  const bar = e.target.closest?.(".bar");
  if (bar) showTip(bar);
});
app.addEventListener("pointerout", (e) => {
  const plot = e.target.closest?.(".plot");
  if (plot && !plot.contains(e.relatedTarget)) hideTip();
});
let frame = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const plot = document.querySelector("#plot");
    if (plot && plot.clientWidth + "x" + plot.clientHeight !== drawnWidth)
      drawChart(false);
  });
}).observe(app);
async function start() {
  const path = location.pathname;
  if (document.body.dataset.account && ["/account", "/signup", "/access"].includes(path)) {
    const { accountPage } = await import("./account.js");
    return accountPage(app, brand, request);
  }
  if (path === "/demo") {
    document.title = "Interactive demo | Outreach Meter";
    return action("demo");
  }
  if (path === "/dashboard") {
    document.title = "Dashboard | Outreach Meter";
    app.innerHTML =
      '<p class="noscript" role="status">Loading your dashboard...</p>';
    setup = await api("setup");
    return refresh({ animate: true });
  }
  if (path !== "/access" && (await request("/auth/session")).signedIn)
    return location.replace("/dashboard");
  app.innerHTML = publicPage({ brand, icon, glyph, code });
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted && location.pathname === "/dashboard") location.reload();
});
start().catch((err) => {
  app.innerHTML =
    '<main class="noscript"><a href="/">Back to home</a> &middot; <a href="/dashboard">Retry dashboard</a></main>';
  error(err);
});
