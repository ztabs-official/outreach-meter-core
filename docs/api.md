# HTTP API

Use the configured application origin. Agent calls to /v1 require `Authorization: Bearer <API_TOKEN>`. The first-party dashboard uses a separate [browser session](deployment.md#dashboard-access) for reads and preview preparation. Use application/json for request bodies. Responses are JSON, with errors shaped as `{"error":"..." }`. The token grants full access including deletion. Do not expose it in HTML, tracking URLs or website scripts.

## Preparation

POST /v1/prepare accepts this shape.

```json
{
  "ref": "n_7a1",
  "campaign": "research_01",
  "prospect": "p_5e2",
  "mode": "experiment",
  "links": [
    {"url": "https://guide.example/brief"},
    {"url": "https://studio.example/story", "direct": true}
  ]
}
```

The optional `Meter-Host` header names the tracker by DNS name only. A standalone Worker accepts its configured tracking hostname and rejects other hostnames. Omit the header to use the default, including on loopback. Keep the API origin unchanged.

Use random opaque references of 1 to 80 ASCII letters, digits, underscores or hyphens. A ref identifies one intended send across campaigns. Campaign is required. Prospect is required for experiment mode. Use at most ten links, each up to 2048 characters. Only HTTPS with a DNS hostname, no credentials or nonstandard ports. IP literals, common local suffixes, whitespace, at signs and an existing om parameter are rejected. Keep URLs generic and free of personal or sensitive data. No resolver or reputation check is performed on redirect destinations. The server never fetches them.

Returns 200 and an object containing ref, campaign, mode, arm, ordered links, pixel (URL or null), state (preview or sent), created, sent, replied and positive. Timestamps are Unix milliseconds or null. Mode defaults to full. The assigned arm determines the actual output.

| Arm | Pixel | Links |
| --- | --- | --- |
| none | null | Original destinations |
| pixel | Unique GIF | Original destinations |
| full | Unique GIF | Bound redirects or direct URLs |

Experiment selects one of these three arms. For other modes arm equals mode. Repeating prepare with the same ref, normalized inputs and tracker returns the same identifiers and current state. Conflicting reuse returns 409. Keep the original link order. A deleted reference has no tombstone and should never be reused.

## Authenticated operations

| Method and path | Input and result |
| --- | --- |
| POST /v1/messages/{ref}/sent | Send an empty object after actual transmission. Sets sent once and returns the message. |
| POST /v1/messages/{ref}/reply | Send {"positive":false} or {"positive":true}. Requires sent. First reply and first positive timestamps are permanent until deletion. True implies reply. Repeated reports never double count or downgrade. |
| GET /v1/messages/{ref} | Message and events, newest first, up to 100. Use ?offset=100 for the next page. Events have id, kind, at, suspected (0 or 1) and nullable zero-based link index. Outcome timestamps are on the message. |
| DELETE /v1/messages/{ref} | Removes the message and all associated events, invalidates tracker URLs and removes the send from analytics. Returns deleted ref. A subsequent request returns 404. |
| GET /v1/stats | Optional campaign and days query parameters. 0 means all time, 1 through 365 include today in UTC. |
| GET /v1/setup | Workspace label, tracker origin, direct site list, message capacity and webhook enabled flag. |

Invalid fields return 400, missing or invalid keys 401, unknown routes or references 404, unsupported methods 405, state conflicts 409, oversized bodies 413, wrong content type 415 and exhausted capacity 429. JSON input is limited to 32 KiB. Back off on service errors and retry writes with the same reference. Check message state after uncertain writes. Never repeat a mailbox send based on the result of a measurement call.

## Reading stats

Both `groups` (campaign and variant) and `series` (UTC send day) use the same metrics. Non-experiment modes combine under normal. Missing rows have no sends. The date filter selects confirmed sends and includes subsequent activity. Rates are fractions rounded to six decimals. A zero denominator yields null, shown as a dash or "No eligible sends" on the dashboard. For totals divide summed counts by summed eligible sends.

| Rate | Numerator | Denominator |
| --- | --- | --- |
| openRate | opens | openEligible counts sends containing a pixel. |
| clickRate | clicks | clickEligible counts sends with at least one redirect. Pixel-only, control, no-link and direct-only sends are excluded. A mix of direct and redirect links qualifies once. |
| siteRate | visits | siteEligible counts sends with at least one instrumented direct site link. A send with both link types qualifies for both site and click rates. |
| positiveRate | positive | Optional agent-reported positive replies divided by all confirmed sends, including untracked controls. Interpret this only if the agent reports outcomes. |

- opens, clicks and visits count distinct messages with at least one human-possible event of that type. A direct site visit or conversion contributes to visits. The conversions field counts sends with at least one possible conversion. Neither site event creates a redirect click. Multiple events on one message count once per metric.
- suspected counts raw suspected events. Its components are suspectedOpens, suspectedClicks and suspectedVisits (including conversions). These events never enter the human-possible counts. An eligible send stays in the denominator even if only bots touched it.
- recent has up to 100 recent engagement and manual outcome events across selected sends. A positive response can produce both reply and positive timeline entries. previews counts all unsent messages in the campaign filter across dates.
- Known scanner, bot, proxy, prefetch and missing user-agent signals are marked suspected. The classifier runs in memory. Image proxies, caching, blocking, preloading, forwarding and unrecognized scanners distort both counts. A human-possible event is weak evidence. No open or click establishes that a person read a message.

## Public endpoints

GET /p/{token}.gif serves a transparent GIF. GET /c/{token}-{index} redirects with 302 to the stored link only. Extra query parameters cannot change it. HEAD and preview requests do not generate events. Only the stamped tracking origin can resolve an identifier. GET requests after confirmation are recorded individually. Treat these URLs as bearer capabilities.

An owned direct site needs its exact hostname in SITE_HOSTS. Full mode appends an opaque om parameter to its HTTPS URL. There is no redirect and no inferred click. On that site, after opt-in, call report("visit", trackerOrigin) or report("conversion", trackerOrigin) from [the example module](../examples/site.js). It posts JSON such as {"event":"visit"} to /site/{om} on the tracking origin. The endpoint handles OPTIONS and verifies the original site Origin and direct link. Success is 204. Origin checks constrain browsers, but a holder of a public token can forge requests. Avoid logging om or leaking it to third parties. Use a restrictive site referrer policy.

## Signed notifications

An operator may configure a single trusted HTTPS endpoint and shared secret. Events are sent as POST JSON with id, ref, campaign, kind, at, suspected (boolean) and link. Kinds are sent, reply, positive, click, open, visit and conversion. Verify Meter-Signature against v1= followed by the lowercase hex HMAC-SHA256 over the exact bytes of Meter-Time, a dot and the raw body, keyed by WEBHOOK_SECRET. Compare in constant time before parsing. Reject timestamps outside a five-minute window (Unix seconds) and deduplicate IDs.

Delivery runs in the background with a five-second timeout, no redirects, retries or guaranteed ordering. Delivery failures log an event ID. Reconcile from the API. No destination can be selected by an API caller.
