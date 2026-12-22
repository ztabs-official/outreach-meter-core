# Outreach Meter

Outreach Meter is an open and click tracking API for email that your agent or your own code already sends from a connected mailbox. Before an email goes out, your agent asks Outreach Meter for a tracking image and tracked links and puts them in the body. The mailbox tool you already use sends it. Afterwards you get open rates and click rates per campaign and a timeline of events for each email.

Outreach Meter never connects to your mailbox, never sends mail and never sees recipients, subjects or message bodies. It stores a random reference for each email. Your agent keeps the private note of which reference went to which person.

This repository is the self-hosted core under the MIT license. It runs as one Cloudflare Worker with one D1 database and includes the API, the dashboard, a CLI, an MCP server for agents and an agent skill.

## How an email gets tracked

1. Your agent calls `prepare` with a random reference, a campaign name and the links it plans to include.
2. Outreach Meter returns a tracking image URL and one tracked URL per link, in the same order.
3. The agent writes the email with those URLs and sends it with its usual mailbox tool.
4. Once the provider accepts the email, the agent calls `sent`. Nothing is counted before this, so drafts and previews never inflate your numbers.
5. Opens and clicks are recorded when the recipient's mail app loads the image or someone follows a tracked link. The agent reads them back with `activity` for one email or `stats` for a campaign.

Emails sent without these steps are not tracked. Your sending setup stays as it is.

## Run it locally

You need Node 22.19 or newer and npm. Wrangler requires 22.19, and the project is developed on Node 24. In a fresh checkout, run these from the directory containing this README.

```sh
npm ci
test -f .dev.vars || cp .dev.vars.example .dev.vars
npm run migrate
npm run dev
```

The second line creates `.dev.vars` from the example only when it does not exist yet, so local settings you already have are kept. `npm run migrate` creates a local database under `.wrangler/state`. `npm run dev` serves the API, the tracker and the dashboard at http://127.0.0.1:8787 and keeps running.

Open http://127.0.0.1:8787 and sign in as `demo@example.test` with the password `local-preview`. This login and the API token in `.dev.vars.example` are public examples. The Worker accepts them only on 127.0.0.1, so they cannot be used on a deployed copy.

To upgrade an existing local copy, stop `npm run dev`, run `npm ci` and `npm run migrate`, then start it again. Migrations run before the new code serves requests, which matters for `migrations/0003_retained.sql`. It adds a message counter, fills it once from the emails already stored and keeps it current from then on. The new code reads that counter on every `prepare`. If your `.dev.vars` has no `DASHBOARD_USERS` line, copy it from `.dev.vars.example` without replacing the rest of the file.

## Track a test email

Open a second terminal in the same directory and point the CLI at your local copy.

```sh
export METER_URL=http://127.0.0.1:8787
export METER_TOKEN="$(sed -n 's/^API_TOKEN=//p' .dev.vars)"
```

Then run the end-to-end check.

```sh
node examples/check.mjs
```

It goes through the whole life of one tracked email on 127.0.0.1, using only your local token.

1. It prepares one email with two regular links in a new campaign with a unique name, and checks that the email is still a preview.
2. It confirms the send, the step your agent takes after the mailbox provider accepts an email.
3. It requests the tracking image and both tracked links the way a mail app and a reader would. It never follows the redirects, so the example destinations are never contacted.
4. It prints the open and click rates for the campaign.

The campaign and reference stay in your local database. The script prints them along with the exact CLI commands to query them again and the command to delete them. Refresh the dashboard to see the campaign, then select it to drill down or open Activity for individual events. Run the script again whenever you want a fresh campaign.

To see what an agent puts in an email, `node examples/prepare.mjs` prints a complete HTML sample with a tracked link, a direct site link and the tracking image. It only works with the stock `SITE_HOSTS=studio.example` setting and fails with `Site is not configured` if your local settings change it. It always uses the reference `demo_note_01`. Delete it when you are done.

```sh
curl -sS -X DELETE http://127.0.0.1:8787/v1/messages/demo_note_01 \
  -H "Authorization: Bearer $METER_TOKEN"
```

To start over with an empty database, stop `npm run dev` and remove `.wrangler/state`.

## Connect your agent

The MCP server in `bin/mcp.mjs` gives an agent five tools named `prepare`, `sent`, `activity`, `stats` and `reply`. The CLI in `bin/meter.mjs` takes the same JSON input from scripts. Both read `METER_URL` and `METER_TOKEN` from the environment. [Agent integration](docs/agents.md) covers MCP client setup, the send workflow, rendering the HTML and experiments.

[SKILL.md](SKILL.md) is an agent skill that tells the agent when to call each tool and what to keep out of tool calls. Install the whole directory as the skill, because the skill refers to `bin/` and `docs/`.

Any code that can make HTTPS requests can call the [HTTP API](docs/api.md) directly. Keep the API token on the server, never in a browser or in an email.

## What the numbers mean

Each rate counts an email once, however many times it was opened or clicked, and only among emails that could produce that signal.

- `openRate` divides emails with at least one counted open by `openEligible`, the confirmed sends for which the API issued a tracking image. If your sender leaves out the image, that email still counts toward the denominator.
- `clickRate` divides emails with at least one click by `clickEligible`, the confirmed sends with at least one tracked link.
- `siteRate` divides emails with a visit or conversion reported by your own website by `siteEligible`, the confirmed sends with at least one instrumented direct site link. Conversions also have a separate count.

Events that look automated are kept out of these rates and reported as `suspected`, `suspectedOpens`, `suspectedClicks` and `suspectedVisits`. The [HTTP API reference](docs/api.md) defines every field.

## Tracking limits

An open or a click is a signal that something fetched a URL. It does not prove that a person read the email or cared about the link.

- Opens need an HTML body and a mail app that loads images. Plain text emails, and mail apps that block images, produce no opens. Tracked links work in plain text.
- A request is marked suspected when its user agent is missing or mentions a bot, proxy, crawler, scanner, preview or a known security gateway such as Proofpoint, Barracuda or Safe Links, or when the browser marks it as a prefetch. Mail services that load images through a proxy and name it in the user agent, such as Gmail's image proxy, therefore show opens as suspected, and those opens stay out of `openRate`.
- Privacy features that preload images with an ordinary browser user agent, and security scanners the classifier does not recognise, are counted as possible human activity. Open rates can be inflated for those recipients.
- A forwarded email carries the same image and links, so activity from the new reader is attributed to the original reference.
- Tracked links point at your tracking hostname and redirect to the destination. Recipients and mail filters see that hostname. You can serve tracking from your own domain, as described in [deployment](docs/deployment.md).

## Opt-outs and personal data

Prepare an email with `"mode":"none"` for anyone who has asked not to be tracked. It returns your original links and no image, and the email counts as sent without entering any open or click denominator. Tracking images and link tracking can require disclosure or consent depending on where you and your recipients are. Check the rules that apply to your sending.

Never put email addresses, names, subjects, message text or secrets in references, campaign names or link URLs. The API rejects anything that is not an opaque ID or a public HTTPS URL, but it cannot tell whether a URL path or query contains personal data. The database stores references, timestamps, destination URLs, random tracking tokens and event types. It has no columns for IP addresses or user agents. Your Cloudflare account may still log request details. [Deployment](docs/deployment.md#operations) covers logging, retention and deletion.

## Deployment

[Deployment and operations](docs/deployment.md) walks through creating the D1 database, setting your HTTPS origins and secrets, adding dashboard users, applying migrations, deploying and checking the result. Nothing in this repository deploys or applies remote migrations on its own. If your copy of this README ends with a Deploy to Cloudflare button, the button does not apply migrations either. They run only when the deploy command you configure includes `wrangler d1 migrations apply`, as the section with the button explains. Cloudflare bills your account for Workers and D1 usage.

## Hosted and self-hosted

A hosted service at https://outreachmeter.app runs the same tracking engine and adds managed workspaces, API keys and custom tracking domain setup. Its account and billing code is not part of this repository. A hosted workspace tracks the image and regular tracked links. Direct site links, `SITE_HOSTS` and webhooks are not available there. They are settings of a copy you deploy yourself. Your agent uses the same MCP server, CLI and skill with either one. Only `METER_URL` and the token change.

You do not need the hosted service or its website to use this repository.

## Development checks

- `npm test` runs the regression tests against an in-memory SQLite database. Node prints an experimental warning for `node:sqlite`, which is expected.
- `npm run build` builds the dashboard assets, type checks the Worker and runs a Wrangler deployment dry run into `dist/`.
- `npm run smoke` runs real HTTP, CLI and MCP checks against the local server started with the example settings.
- `npm run browser` drives the dashboard at desktop and phone sizes with Chrome, or with the Chromium binary in `CHROME_PATH`, and saves screenshots to `artifacts/`.

The smoke and browser checks create and delete their own test emails. Set `METER_TEST_PORT` if the local server is not on port 8787.

## Documentation

- [Agent integration](docs/agents.md) covers MCP setup, the send workflow and experiments.
- [HTTP API](docs/api.md) covers request fields, errors, rate definitions, public tracking URLs and webhooks.
- [Deployment and operations](docs/deployment.md) covers Cloudflare setup, dashboard access, backups and monitoring.
- [Agent skill](SKILL.md) holds the instructions for your agent.

## License

The source code is available under the [MIT license](LICENSE). The dashboard bundles the DM Sans font and Heroicons from npm during `npm run assets`. Their own licenses are copied to `public/vendor/` alongside them.

## Deploy your copy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fztabs-official%2Foutreach-meter-core)

Review [deployment settings](docs/deployment.md) first. Supply your HTTPS origins and a unique API_TOKEN. Replace all local example values. Use `npm run assets` as the build command. With the newly provisioned D1 binding, use `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` for deployment. Confirm the destination account before applying migrations. Bind custom hostnames in your own zone.
