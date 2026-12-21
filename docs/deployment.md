# Deployment and operations

The repository runs locally by default. Nothing in the build applies remote migrations or deploys a Worker.

## Operator checklist

1. Use a dedicated D1 database and Worker. Set database_name and database_id in wrangler.jsonc to your own values. Keep separate configurations and secrets for each environment. Review the SQL in migrations/ and back up existing data before applying migrations. The D1 binding must be DB.
2. Set APP_ORIGIN and TRACK_ORIGIN to canonical HTTPS origins without trailing slashes. For a single hostname use the same value. To bind your own tracking name independently, attach it to this Worker in your Cloudflare zone, confirm DNS and certificate readiness and set TRACK_ORIGIN accordingly. Keep run_worker_first enabled. Serve API and dashboard only on APP_ORIGIN. Disable caching for the API and public tracking paths. Changing the tracking origin invalidates old URLs.
3. Set SITE_HOSTS to a comma-separated list of exact, lowercase owned site hostnames without spaces or leave it empty. Direct mode requires the site integration in docs/api.md.
4. Generate a unique, high-entropy API_TOKEN, for example with `openssl rand -hex 32`. Store it as a Worker secret. Never ship the development key. Use secret injection for agents. Provision browser users separately as described below. Rotate on suspected disclosure and update all clients.
5. Leave notifications off by default. To enable them, set WEBHOOK_URL to an operator-controlled public HTTPS URL and WEBHOOK_SECRET to an independent random secret of at least 32 characters. Use a receiver with stable trusted DNS. No user-supplied hosts. Reject private routing at the egress boundary. The URL validator excludes literal IPs, local suffixes, credentials and nonstandard ports. It does not pin DNS answers. Never put secrets in URL parameters.
6. Run local tests, build and review the dry run. For an authorized rollout, provision the database, apply remote D1 migrations, configure secrets and publish the Worker with its assets. Use Cloudflare's D1 migration and Worker deployment tooling for the target environment. This project provides no automatic publishing step.

## Dashboard access

The root opens sign-in or the authenticated dashboard. The synthetic example at /demo is public. The dashboard reads from the authenticated API. There is no public registration or email delivery. A workspace administrator provisions access and handles password resets.

1. Apply migration 0002_sessions.sql. From the source directory, run `node scripts/dashboard-user.mjs operator@example.test` in a private terminal, substituting the operator's login email. The script generates a random password and prints it once to standard error. Store it in a password manager. Do not use a mailbox password or record terminal output.
2. Store the JSON array printed to standard output in the DASHBOARD_USERS Worker secret. Combine records into one array with unique lowercase login emails. Use workspace `default`. The record holds a salt and PBKDF2-SHA256 verifier. The example account is rejected outside loopback. An empty list leaves browser sign-in disabled.
3. To reset access, generate a new record and replace the old one. Remove an entry to disable it. Changing an account invalidates its sessions on the next request. Keep other entries intact when rotating. Share passwords through a secure channel.

POST /auth/login accepts email and password as JSON and returns an HttpOnly, SameSite=Strict session cookie with an eight-hour lifetime. HTTPS adds Secure and a host-only prefix. GET /auth/session returns sign-in status. POST /auth/logout deletes the session and clears the cookie. Requests using browser credentials require the X-Meter-UI header set to 1. Mutations require the configured Origin. The browser may read reports, inspect messages and prepare previews. Reporting sends and replies or deleting message data requires an agent credential.

D1 stores digests of session identifiers and account records, plus a temporary digest of the source address for the sign-in limit of 20 attempts per five minutes. Expired records are ignored and pruned during login. Apply edge rate limits too. Keep login payloads, cookies, configuration and CLI output out of logs.

## Operations

- Test a synthetic preview, sent transition, public GET without following redirects, reply and delete after a configuration change. Check that the wrong hostname and invalid credentials fail. Watch D1 latency, error counts, hook failures and event growth.
- Use edge rate limits and abuse controls for public endpoints and API authentication. Public IDs are unguessable capabilities, but a holder can replay them. Restrict access to the preparation API to prevent redirect abuse. The default retained message ceiling is one million. Aggregate queries scan selected messages and events. Benchmark your expected volume, especially all-time views.
- D1 stores opaque identifiers, timestamps, assigned arms, original destination URLs, random tracker tokens, outcome flags and event classifications. There are no raw IP or user-agent columns. Infrastructure logs may still contain request metadata. Minimize request logging and retention, including website and webhook logs. Use generic URLs. Choose an appropriate deletion schedule and issue DELETE per reference from the local ledger. Deletion removes live rows. Handle downstream copies and backups separately.
- Keep the experiment seed with the database. Before a migration, test restoring a backup and retain a compatible Worker version. On failure stop writes, restore a compatible schema and code pair, then reconcile from the local send ledger. Never resend based on missing telemetry. Unconfirmed previews, late confirmations and blocked tracking can undercount activity.
- Notifications are best effort. For reliable downstream processing poll and reconcile message state. No delivery queue or mailbox integration is included.
