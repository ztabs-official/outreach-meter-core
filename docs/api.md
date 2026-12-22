# HTTP API

This is the HTTP API of a self-hosted Outreach Meter Worker. Your code or your agent calls it before and after each email it sends. Outreach Meter never sends email and never reads a mailbox. It hands you tracked links and an image, and records what happens to them after you confirm the send.

All paths below are relative to your `APP_ORIGIN`. Tracking URLs live on `TRACK_ORIGIN`, which can be the same origin. [deployment.md](deployment.md) covers both settings.

## Quick path

To track an email, prepare it, send it through your provider, then confirm the send. Reading results and deleting records are optional. Set the two variables once per terminal. In Bash or Zsh the `read` line waits for you to paste your `API_TOKEN` without echoing it.

```sh
export METER_URL="https://meter.example"   # your APP_ORIGIN
read -rs METER_TOKEN && export METER_TOKEN
```

Step 1. Before writing the email, reserve a reference and get tracked links.

```sh
curl -sS "$METER_URL/v1/prepare" \
  -H "Authorization: Bearer $METER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "ref": "n_7a1",
    "campaign": "research_01",
    "prospect": "p_5e2",
    "links": [
      {"url": "https://guide.example/brief"},
      {"url": "https://studio.example/story"}
    ]
  }'
```

The answer has the shape shown under [Response](#response). Running it again with the same body returns the same links. Step 2 is yours. Put the returned `links` and `pixel` in the email and send it from your own mailbox.

Step 3. Only after your provider accepted the email, confirm the send. Don't run this for an email that wasn't sent, because a confirmation can't be undone.

```sh
curl -sS -X POST "$METER_URL/v1/messages/n_7a1/sent" \
  -H "Authorization: Bearer $METER_TOKEN" \
  -H "Content-Type: application/json" -d '{}'
```

Step 4. Read one email's events, or a campaign's numbers.

```sh
curl -sS "$METER_URL/v1/messages/n_7a1" \
  -H "Authorization: Bearer $METER_TOKEN"
```

```sh
curl -sS "$METER_URL/v1/stats?campaign=research_01" \
  -H "Authorization: Bearer $METER_TOKEN"
```

Step 5, optional. After a reply arrives in your mailbox, record whether it was positive. Outreach Meter never sees the reply.

```sh
curl -sS -X POST "$METER_URL/v1/messages/n_7a1/reply" \
  -H "Authorization: Bearer $METER_TOKEN" \
  -H "Content-Type: application/json" -d '{"positive":true}'
```

Step 6. When you no longer need the data, delete the reference. This removes its events and stops its tracking URLs working, and it can't be undone.

```sh
curl -sS -X DELETE "$METER_URL/v1/messages/n_7a1" \
  -H "Authorization: Bearer $METER_TOKEN"
```

Nothing is counted until step 3. Opening or clicking a prepared email that was never confirmed returns the normal image or redirect and records nothing, so test previews don't pollute your numbers.

## Requests and authentication

Agent calls to `/v1` send `Authorization: Bearer <API_TOKEN>`. The token is 24 to 256 printable ASCII characters, and it can read, write and delete everything in the workspace. Keep it on a server or in a secret store, and never put it in HTML, an email, a tracking URL or a website script.

The first-party dashboard uses a separate [browser session](deployment.md#dashboard-access) instead. A browser session can call any `GET` route and `POST /v1/prepare`. Confirming sends, recording replies and deleting need the API token.

Request bodies are JSON sent with `Content-Type: application/json`, up to 32 KiB. Top-level fields a route doesn't accept are rejected, so a body can't carry an email address or message text by accident. Responses are JSON with `Cache-Control: no-store`. Errors look like `{"error":"Unknown reference"}`.

Times are Unix milliseconds, or `null` when something hasn't happened yet. Webhook signatures are the one exception and use Unix seconds.

`ref`, `campaign` and `prospect` are opaque IDs of 1 to 80 ASCII letters, digits, underscores or hyphens. They are stored exactly as sent. Generate them randomly rather than deriving them from a person's address or name.

## Preparation

`POST /v1/prepare` reserves a reference and returns the links and image to put in one email.

```json
{
  "ref": "n_8c4",
  "campaign": "trial_02",
  "prospect": "p_9d3",
  "mode": "full",
  "links": [
    {"url": "https://guide.example/brief"},
    {"url": "https://studio.example/story", "direct": true}
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `ref` | Yes | One intended send. Unique per workspace across all campaigns. |
| `campaign` | Yes | Groups sends for `/v1/stats`. |
| `prospect` | Only for `experiment` | A stable random ID for the recipient. Stored, used for experiment assignment and compared on retries. It is not returned. |
| `mode` | No | `full` (default), `pixel`, `none` or `experiment`. |
| `links` | No | Up to ten objects with `url` and an optional boolean `direct`. Defaults to no links. |

Each `url` must start with `https://`, be at most 2048 characters and use a DNS hostname with a letter-only top-level label. These are rejected with `400`.

- IP literals and hostnames ending in `localhost`, `internal`, `local`, `lan`, `home`, `arpa` or `onion`
- Credentials, and an `@` or `%40` anywhere in the URL, including the query string
- Whitespace, backslashes and control characters
- A nonstandard port. `:443` is accepted and dropped during normalization.
- An existing `om` query parameter

URLs are normalized with the WHATWG URL parser, so `https://Guide.example` comes back as `https://guide.example/`. Keep URLs generic and free of personal data. The server never fetches a destination and runs no reputation check on it.

`direct: true` marks a link to a website you own. Its exact hostname must be listed in `SITE_HOSTS`, otherwise prepare returns `400 Site is not configured`. See [direct site links](#direct-site-links).

### Response

`200` with this object. `sent` and `reply` return the same shape. `GET /v1/messages/{ref}` returns it too, plus an `events` array described under [events and pagination](#events-and-pagination). This example answers the request above on a Worker with `TRACK_ORIGIN` set to `https://go.example` and `SITE_HOSTS` set to `studio.example`. Without that `SITE_HOSTS` value, the direct link is rejected with `400 Site is not configured`, so drop `"direct": true` to try it on another installation.

```json
{
  "ref": "n_8c4",
  "campaign": "trial_02",
  "arm": "full",
  "mode": "full",
  "links": [
    "https://go.example/c/7c2e9a41d05b4f3e8a6d1b0c9f2e3a54-0",
    "https://studio.example/story?om=7c2e9a41d05b4f3e8a6d1b0c9f2e3a54-1"
  ],
  "pixel": "https://go.example/p/e41b7d2c96a04f58b3c1a0d9e8f7b625.gif",
  "state": "preview",
  "created": 1797799000000,
  "sent": null,
  "replied": null,
  "positive": null
}
```

`links` keeps the order you sent. Use each entry where the original URL would have gone. When `pixel` is `null`, leave the image out entirely. `state` is `preview` until the send is confirmed, then `sent`.

### Modes and arms

`arm` decides what the email actually carries.

| Arm | Pixel | Links |
| --- | --- | --- |
| none | null | Original destinations |
| pixel | Unique GIF | Original destinations |
| full | Unique GIF | Bound redirects or direct URLs |

For `full`, `pixel` and `none`, the arm equals the mode. Use `none` for anyone who asked not to be tracked. A `full` send with no links gets a pixel only.

`experiment` assigns one of the three arms per campaign and prospect, roughly a third each, keyed by a random seed stored in the database. The same prospect in the same campaign always gets the same arm. It is meant for checking whether tracking itself changes reply rates, together with the [reply call](#authenticated-operations).

### Retries and conflicts

Repeating prepare with the same `ref`, campaign, prospect, mode, normalized links and tracker returns the same identifiers and the current state, including after the send is confirmed. Reusing a `ref` with any of those changed returns `409`. Repeating prepare works even when the workspace is full, because it finds the existing record.

Each workspace keeps at most 1,000,000 messages, previews and sent emails together. When it is full, preparing a new `ref` returns `429 Message capacity reached` until you delete old references. The Worker reads this count from a counter that `migrations/0003_retained.sql` creates, so apply that migration before deploying this release. Until it runs, every prepare fails with `500`. See [backups and upgrades](deployment.md#backups-and-upgrades).

The optional `Meter-Host` header names the tracking hostname, as a DNS name only. A standalone Worker serves one tracker, so the header must match the hostname of `TRACK_ORIGIN` (or `APP_ORIGIN` when `TRACK_ORIGIN` is unset). Any other valid hostname returns `403`, and a malformed one returns `400`. Leave it out to use the default, which is the only option on loopback. Keep sending API calls to `APP_ORIGIN` either way.

## Authenticated operations

| Method and path | Input and result |
| --- | --- |
| POST /v1/messages/{ref}/sent | Body `{}`. Call only after your provider accepted the email. The first call sets `sent` and later calls return the message unchanged. |
| POST /v1/messages/{ref}/reply | Body `{"positive":false}` or `{"positive":true}`. Requires a confirmed send, otherwise `409`. The first reply time and the first positive time never change until deletion. `true` also sets `replied`. A later `false` never clears `positive`, and repeats never count twice. |
| GET /v1/messages/{ref} | The message plus `events`, newest first, up to 100. Add `?offset=100` for the next page. |
| DELETE /v1/messages/{ref} | Removes the message and all its events, makes its tracking URLs return `404` and takes it out of every stat. Returns `{"deleted":"n_7a1"}`. A repeat returns `404`. Nothing marks the ref as used afterwards, so a later prepare with it starts a fresh record. Don't reuse it. |
| GET /v1/stats | Optional `campaign` and `days` query parameters. See [reading stats](#reading-stats). |
| GET /v1/setup | `{"workspace":"default","tracker":"https://go.example","sites":["studio.example"],"limit":1000000,"webhook":false}`. `webhook` is `true` whenever `WEBHOOK_URL` is set. |

Reply recording is optional. Outreach Meter never sees the reply. Your agent decides whether it was positive and reports only the boolean.

### Events and pagination

Each event has `id`, `kind` (`open`, `click`, `visit` or `conversion`), `at`, `suspected` (`0` or `1`) and `link`, the zero-based index of the link in your prepare order, or `null` for opens. Reply and positive times live on the message, not in `events`.

Events are ordered by `at` and then `id`, newest first. `offset` accepts any non-negative integer and pages are fixed at 100. A page with fewer than 100 events is the last one. Events arriving while you page shift later pages, so deduplicate by `id`.

### Errors

| Status | When |
| --- | --- |
| 400 | Invalid JSON, unexpected fields, an invalid ID, link, mode, `positive`, `offset` or `days`, or `experiment` without `prospect` |
| 401 | No bearer token, a malformed one, a wrong one, or no valid browser session |
| 403 | A browser session calling a route that needs the API token, or a `Meter-Host` this Worker doesn't serve |
| 404 | Unknown route, unknown or deleted `ref`, or an API call to a host other than `APP_ORIGIN` |
| 405 | An unsupported method on a known route, such as `PUT /v1/stats` or `GET .../sent` on an existing message |
| 409 | A reused `ref` with different input, a reply before `sent`, or a message deleted during the call |
| 413 | A body over 32 KiB |
| 415 | A body without `Content-Type: application/json` |
| 429 | The workspace holds 1,000,000 messages |
| 500 | An unexpected server or database failure |
| 503 | `API_TOKEN` is unset or shorter than 24 characters, the public development token is used over HTTPS, or `WEBHOOK_URL` is set with an invalid URL or with `WEBHOOK_SECRET` missing or under 32 characters (`Invalid webhook configuration`, returned after authentication) |

The `error` text names the exact check, for example `Expected a public HTTPS URL` or `Reserved parameter om`.

### Limits and retries

The Worker applies no request rate limit of its own. Add edge rate limits as [deployment.md](deployment.md#operations) describes. The limits it enforces are 32 KiB per body, ten links per email, 2048 characters per URL and 1,000,000 retained messages.

Every write is safe to repeat with the same `ref` and the same body. After a `5xx` or a network error, back off and retry unchanged. If you can't tell whether a write landed, read the message and check `state`, `sent`, `replied` and `positive`. After a retried `DELETE`, a `404` means the reference is already gone.

Never repeat a mailbox send because a measurement call failed or timed out. If the provider refused the email, don't call `sent`. The record stays a preview and counts nothing. If the send itself timed out, check the provider before confirming. Prepare a new `ref` for every new email, including a rewritten one.

## Reading stats

`GET /v1/stats` returns `groups`, `series`, `recent` and `previews`.

| Parameter | Values |
| --- | --- |
| `campaign` | One campaign ID. Leave it out for all campaigns. |
| `days` | `0` (default) for all time, or `1` to `365`. `1` means since 00:00 UTC today, and `7` means today plus the six previous UTC days. |

The date filter selects emails by when they were confirmed sent, then includes all their activity, however late. A campaign with no sends in the window returns empty `groups` and `series`.

- `groups` has one row per campaign and variant, most recently sent first. `variant` is the arm for `experiment` sends and `normal` for every other mode.
- `series` has one row per UTC send day, as `day` in `YYYY-MM-DD`, oldest first. Days without sends have no row.
- `recent` holds the latest 100 entries across the selected sends, with `ref`, `campaign`, `kind`, `at`, `suspected` and `link`. Suspected events are included and flagged. A positive reply appears as both a `reply` and a `positive` entry.
- `previews` counts every unconfirmed message in the campaign filter. It ignores `days`.

Both `groups` and `series` rows carry the same metrics.

| Rate | Numerator | Denominator |
| --- | --- | --- |
| openRate | opens | openEligible counts sends that were issued a pixel, even if the sender left the image out. |
| clickRate | clicks | clickEligible counts sends with at least one redirect link. Pixel-only, control, no-link and direct-only sends are excluded. A mix of direct and redirect links qualifies once. |
| siteRate | visits | siteEligible counts sends with at least one direct site link. A send with both link types qualifies for both site and click rates. |
| positiveRate | positive | All confirmed sends in the row, including `none` controls. Meaningful only if your agent reports replies. |

- `sent` counts confirmed sends. `replies` and `positive` count sends with a recorded reply and a positive one.
- `opens`, `clicks` and `visits` count distinct sends with at least one event of that kind that wasn't suspected. An email opened five times adds one to `opens`. A visit or a conversion both count toward `visits`, and neither counts as a click. `conversions` counts sends with at least one conversion that wasn't suspected.
- `suspected` counts raw suspected events, so five suspected opens on one send add five. It splits into `suspectedOpens`, `suspectedClicks` and `suspectedVisits`, the last including conversions. Suspected events never enter the distinct counts, and a send touched only by a scanner stays in the denominator.
- Rates are fractions from 0 to 1, rounded to six decimals. A zero denominator gives `null`, which means nothing could be measured and is different from `0`. The dashboard shows it as a dash or "No eligible sends". To combine rows, add the counts and divide, rather than averaging rates.

An event is marked suspected when the user agent is missing or contains `bot`, `proxy`, `crawler`, `scanner`, `preview`, `spider`, `curl`, `wget`, `headless`, `barracuda`, `proofpoint` or `safelinks`, or when a `Purpose` or `Sec-Purpose` header contains `prefetch` or `preview`. The check is a case-insensitive substring match done in memory, and the user agent is not stored. So testing a link with `curl` records a suspected click, and an image proxy that names itself a proxy is marked suspected even when a person opened the email. Proxies, caching, image blocking and unrecognized scanners all distort counts in both directions. An open or click that wasn't suspected is weak evidence, and none of them proves a person read the email.

## Public endpoints

Tracking URLs need no token and are served only on the tracking origin that was stamped into them at prepare time.

| Route | Response | Records |
| --- | --- | --- |
| GET /p/{token}.gif | `200`, a 1 by 1 transparent GIF | `open` |
| GET /c/{token}-{index} | `302` to the stored URL for that link | `click` with `link` set |
| HEAD on either | Same status, no body | Nothing |

Extra query parameters can't change a redirect destination. Every confirmed `GET` is recorded as its own event, and requests before confirmation record nothing. Unknown or deleted tokens return `404`. Once a token and link index check out, the image or redirect is served even if the event write fails. That event is lost. It never appears in the API or stats, no notification is sent and `Tracking event write failed` is logged with the kind and event ID. A site report returns `500` instead, so the site can retry it. Counts can therefore be missing events, and nothing in the API guarantees that every open or click is recorded. Responses carry `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow`. Treat these URLs as bearer capabilities, since anyone holding one can request it.

### Direct site links

A direct link keeps your site's own URL and adds an opaque `om` parameter in `full` sends, so there is no redirect and no click event. The site reports activity itself after the visitor opts in. Call `report("visit", trackerOrigin)` or `report("conversion", trackerOrigin)` from [the example module](../examples/site.js). It reads `om` from the page URL and posts `{"event":"visit"}` or `{"event":"conversion"}` to `/site/{om}` on the tracking origin.

The endpoint answers `OPTIONS` preflight with `204`. A `POST` succeeds with `204` only when the `Origin` header equals the origin of the stored direct link, its hostname is still in `SITE_HOSTS` and the body uses `Content-Type: application/json`. Otherwise it returns `403`, `400` or `415`. A non-direct link index returns `404`. Each confirmed report is recorded, and repeats count once in `visits` and `conversions`.

Origin checks only constrain browsers. Anyone holding an `om` value can forge a report, so avoid logging it or leaking it to third parties, and use a restrictive referrer policy on the site.

## Signed notifications

Notifications are off unless the operator sets `WEBHOOK_URL` to a public HTTPS URL without a fragment and `WEBHOOK_SECRET` to at least 32 characters. Each new event is sent as a `POST` with a JSON body to that single endpoint. No API caller can choose a destination.

```json
{
  "id": "6d1ef122ec0b44f5b5cfa9c01914763a",
  "ref": "n_7a1",
  "campaign": "research_01",
  "kind": "click",
  "at": 1797798409779,
  "suspected": false,
  "link": 0
}
```

`kind` is `sent`, `reply`, `positive`, `open`, `click`, `visit` or `conversion`. `sent`, `reply` and `positive` fire once per message, on the first transition only. A first positive reply sends both `reply` and `positive`. Tracking events fire for every recorded request, including suspected ones, with `suspected` as a boolean. Nothing fires for previews. For tracking events, `id` matches the event `id` in `GET /v1/messages/{ref}`. For the other kinds, treat `id` as an opaque string. `link` is `null` except for clicks, visits and conversions.

Verify before parsing. `Meter-Signature` is `v1=` followed by the lowercase hex HMAC-SHA256 of the exact bytes of `Meter-Time`, a dot and the raw body, keyed by `WEBHOOK_SECRET`. `Meter-Time` is Unix seconds. Compare in constant time, reject times more than five minutes from now and skip IDs you've already handled.

Delivery runs in the background and never delays the API or tracking response. Each event is attempted once with a five-second timeout. Redirects and non-2xx responses count as failures. There are no retries and no ordering guarantee. A failure logs `Webhook delivery failed` with the event ID. A webhook setting that fails validation makes every authenticated `/v1` call return `503 Invalid webhook configuration`, including `GET /v1/setup`. Requests without valid credentials still get `401` first, and tracking URLs keep working, but their notifications fail and are logged. Fix the URL or secret, or remove `WEBHOOK_URL`, and the API recovers. Delivery is never guaranteed. Treat the API as the record of stored events and reconcile from it, and keep your own send ledger as the record of what went out.
