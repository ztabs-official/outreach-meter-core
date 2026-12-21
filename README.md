# Outreach Meter

Track email opens and link clicks for messages your agent sends through your existing mailbox. Compare open rates and click rates across campaigns, then inspect the timeline for a single message. Outreach analytics also covers visits and conversions on your own site.

The dashboard, JSON API, CLI and MCP server report suspected automation separately. Open rates count only sends with a pixel. Click rates count only sends with a tracked redirect. A direct link to your own site can record a visit separately when the visitor consents.

Outreach Meter runs on a self-hosted Cloudflare Worker with D1. Your agent prepares messages locally and handles replies in your mailbox. Tracking works without sharing reply outcomes. For optional experiments, the agent can report positive replies by opaque reference to compare untracked, pixel-only and tracked-link sends. Outreach Meter never connects to your mailbox or sends mail.

## Local quick start

Use Node 24 and npm. Run these commands in the directory containing this README.

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run migrate
npm run dev
```

Open http://127.0.0.1:8787 and select **Continue as local user** to open the local D1 workspace at /dashboard. The equivalent synthetic login is `demo@example.test` with password `local-preview`. Use the sample settings only on loopback.

The browser uses an eight-hour session. Refreshing keeps you signed in and signing out revokes the session. Agent credentials belong in the CLI and MCP environment. See [dashboard access](docs/deployment.md#dashboard-access) for provisioning and recovery. If upgrading a local installation, apply migrations and add the DASHBOARD_USERS line from .dev.vars.example to your existing local settings before restarting.

In another terminal in this directory, try the synthetic workflow. The example writes HTML to stdout. It only calls prepare. The sent command simulates confirmation on the local database. Actual opens and clicks appear when their respective tracking URLs are requested.

```sh
export METER_URL=http://127.0.0.1:8787
export METER_TOKEN=synthetic-local-only-change-me-987654321
node examples/prepare.mjs
node bin/meter.mjs sent '{"ref":"demo_note_01"}'
node bin/meter.mjs activity '{"ref":"demo_note_01"}'
node bin/meter.mjs stats '{"campaign":"design_partners"}'
```

Refresh the dashboard. Click a campaign to drill down. Adjust the send window or open Activity to inspect individual events. Never put addresses, names, message bodies or secrets in IDs or destinations. Collect tracking signals only where appropriate and honor opt-outs.

## Verification

- Run `npm test` for isolated SQLite regression tests. The Node SQLite experimental notice is expected on Node 24.
- Run `npm run build` for local assets, strict Worker type checking and a Wrangler deployment dry run.
- With the local server and default example configuration running, run `npm run smoke` for real HTTP, command line and stdio tests. Run `npm run browser` with Chrome installed or CHROME_PATH pointing at a Chromium executable. It checks desktop and mobile layouts and writes screenshots to artifacts/. Both suites create and delete synthetic messages.
- Assets build from locked npm packages. The dashboard loads DM Sans and Heroicons locally. Their licenses are copied to public/vendor/ during asset generation. Source is MIT licensed.

## Guides

- [API and event semantics](docs/api.md)
- [Agent integration, experiments and HTML](docs/agents.md)
- [Deployment and operations](docs/deployment.md)
- [Agent skill](SKILL.md)

## Deploy your copy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fztabs-official%2Foutreach-meter-core)

Review [deployment settings](docs/deployment.md) first. Supply your HTTPS origins and a unique API_TOKEN. Replace all local example values. Use `npm run assets` as the build command. With the newly provisioned D1 binding, use `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` for deployment. Confirm the destination account before applying migrations. Bind custom hostnames in your own zone.
