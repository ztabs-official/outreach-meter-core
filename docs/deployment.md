# Deployment and operations

A deployed copy is one Cloudflare Worker and one D1 database in your own Cloudflare account. The Worker serves the API and dashboard on `APP_ORIGIN` and the tracking image and links on `TRACK_ORIGIN`, which can be the same hostname. There is no other server, queue or scheduled job.

Nothing in this repository deploys a Worker or applies remote migrations on its own. Every remote step below is a command you run.

You need a Cloudflare account, this directory with `npm ci` already run, and Wrangler signed in with `npx wrangler login`. Check that Wrangler is pointed at the account you intend before running any remote command.

## 1. Create the database

```sh
npx wrangler d1 create outreach-meter
```

Copy the `database_id` it prints into `d1_databases` in `wrangler.jsonc`, and set `database_name` to the name you used. Keep the binding name `DB`. Use a separate database and Worker for each environment, such as staging and production.

## 2. Set your addresses

Replace the loopback values in `vars` in `wrangler.jsonc`.

```jsonc
"vars": {
  "APP_ORIGIN": "https://meter.example",
  "TRACK_ORIGIN": "https://go.example",
  "SITE_HOSTS": ""
}
```

| Setting | What it holds |
| --- | --- |
| `APP_ORIGIN` | The HTTPS origin for the API and dashboard, with no path or trailing slash. A `workers.dev` address works. |
| `TRACK_ORIGIN` | The HTTPS origin used in tracking URLs. Use the same value as `APP_ORIGIN` for a single hostname. |
| `SITE_HOSTS` | Comma-separated exact, lowercase hostnames of your own websites that may report visits from direct links. Leave it empty if you don't use direct links. |

Choose `TRACK_ORIGIN` before you send real email. Every tracking URL contains it, and the Worker only answers URLs issued for its current value. Changing it later breaks the links and images in every email already sent.

To keep `npm run dev` working after this change, add the loopback values to your existing `.dev.vars` without replacing its other lines. Values in `.dev.vars` override `vars` during local development.

```sh
APP_ORIGIN=http://127.0.0.1:8787
TRACK_ORIGIN=http://127.0.0.1:8787
SITE_HOSTS=studio.example
```

## 3. Set the API token

Generate a token and save it in your password manager or secret store first, because Cloudflare cannot show it to you again.

```sh
openssl rand -hex 32
npx wrangler secret put API_TOKEN
```

Paste the token when Wrangler asks for it. Over HTTPS the Worker answers API requests with 503 until `API_TOKEN` differs from the public example in `.dev.vars.example`. Anyone holding the token can read and delete all tracking data, so give it to agents through a secret store as shown in [agent integration](agents.md).

## Dashboard access

The dashboard at `APP_ORIGIN` opens the sign-in page or, when signed in, the dashboard. A sample dashboard with synthetic data is public at `/demo`. There is no public registration or password reset email. You create and reset logins yourself.

1. In a private terminal, run the account script with the person's login email.

   ```sh
   node scripts/dashboard-user.mjs operator@example.test
   ```

   It prints a random password once to stderr and a JSON array to stdout. Save the password in a password manager and share it through a secure channel. Never reuse a mailbox password.

2. Store the JSON array as the `DASHBOARD_USERS` secret with `npx wrangler secret put DASHBOARD_USERS`. For several people, combine their records into one array with unique lowercase emails, each with workspace `default`.

3. Keep a private copy of the current array, for example in your password manager. Cloudflare cannot show secret values, and you need the array to add, reset or remove a person later.

To reset a password, generate a new record for that email and replace the old one in the array. To remove access, delete the record. Either change ends that person's sessions on their next request and leaves everyone else signed in. With an empty or missing `DASHBOARD_USERS`, browser sign-in is off. The example login from `.dev.vars.example` is refused anywhere except 127.0.0.1.

Sessions last eight hours in an HttpOnly, SameSite=Strict cookie, which is Secure and host-only over HTTPS. A signed-in browser can read reports, inspect emails and prepare previews. Marking emails sent, recording replies and deleting data need the API token. Browser requests must carry the `X-Meter-UI: 1` header, and changes must come from `APP_ORIGIN`.

Sign-in allows 20 attempts per source address in five minutes. The database stores digests of session IDs, a digest of the source address for that limit, and no passwords. Add Cloudflare rate limiting on `/auth/login` as well.

## 4. Optional webhooks

Webhooks are off while `WEBHOOK_URL` is unset. When it is set, Outreach Meter posts each confirmed send, reply, positive reply, open, click, visit and conversion to one HTTPS endpoint you control, signed with `WEBHOOK_SECRET`.

```sh
npx wrangler secret put WEBHOOK_URL
openssl rand -hex 32
npx wrangler secret put WEBHOOK_SECRET
```

Save the webhook secret for your receiver before pasting it. It must be at least 32 characters. If `WEBHOOK_URL` is set and the URL is invalid or the secret is missing or too short, every authenticated `/v1` request returns 503 with `Invalid webhook configuration` until you fix it. Tracking URLs keep working. The URL must use HTTPS with a DNS hostname, no port, no credentials and no fragment, and should carry no secrets in its query. These checks do not pin DNS answers, so point it at a hostname whose DNS you control. Delivery is a single attempt with a five-second timeout, and failures are only logged. Treat webhooks as a prompt to fetch fresh data from the API. The [HTTP API reference](api.md) explains how to verify the signature.

## 5. Apply the schema and deploy

Review the SQL in `migrations/`, then build and deploy.

```sh
npm run build
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

`npm run build` generates the dashboard's font and icon files in `public/vendor/`, type checks the Worker and runs a deployment dry run. Wrangler asks you to confirm before it applies migrations.

Keep `run_worker_first` enabled in `wrangler.jsonc`. The Worker sends `no-store` on API and tracking responses. If you add Cloudflare cache rules in front of it, exclude the API, `/auth/`, `/p/`, `/c/` and `/site/` paths.

## Tracking on your own domain

To serve tracking URLs from a name such as `go.example`, add it to this Worker as a custom domain in your Cloudflare zone. When DNS and the certificate are ready, set `TRACK_ORIGIN` to `https://go.example` and deploy again. Only do this before real sends, or accept that earlier links stop working. The API and dashboard keep answering only on `APP_ORIGIN`.

## Check the deployment

Point the CLI at your copy with the new token, as in [agent integration](agents.md), and run through these.

1. `GET /v1/setup` with the token returns your `TRACK_ORIGIN` as `tracker`.
2. `prepare` for a test reference returns links and a pixel on your tracking origin.
3. After `sent`, opening the pixel URL in a browser and following a tracked link adds an open and a click to `activity`. Use `curl -sI` rather than `curl -L` to see the 302 without following it.
4. A request with no token and a request with the example token both get 401. A request for the API on the tracking hostname gets 404 when the two origins differ.
5. You can sign in to the dashboard and see the test campaign.
6. `DELETE /v1/messages/{ref}` for the test reference succeeds, and reading it afterwards returns 404.

Repeat this after any configuration change.

## Operations

### Rate limits and abuse

Tracking URLs are unguessable, but anyone who has one can request it again and add events. Add Cloudflare rate limiting in front of `/p/`, `/c/`, `/site/`, `/auth/login` and `/v1/`. Only your agents should hold the token, because `prepare` can create redirects to any public HTTPS URL. Redirect destinations are not checked against reputation lists.

### Capacity

A deployed copy keeps at most one million emails. At that point `prepare` returns 429 until you delete references. Stats queries scan the selected emails and their events, so all-time views get slower as data grows. Test with your expected volume and watch D1 query latency, error counts and the size of the events table.

### Data, logs and deletion

D1 stores references, campaign and prospect IDs, timestamps, assigned groups, destination URLs, random tracking tokens, reply outcomes and event types. It has no columns for IP addresses, user agents or email content. Cloudflare request logs, your website's logs and your webhook receiver can still hold request details, so keep their logging and retention to what you need.

Choose how long to keep data. To delete an email, call `DELETE /v1/messages/{ref}`, which removes its events, disables its tracking URLs and removes it from stats. Deletion does not reach backups, exports or webhook copies, so clean those separately. Never reuse a deleted reference.

### Backups and upgrades

D1 Time Travel can restore the database to an earlier point, and `npx wrangler d1 export outreach-meter --remote --output backup.sql` writes a SQL copy. The experiment assignment key is stored in the database, so a restore must include it for groups to stay stable.

To upgrade to a new release, apply its migrations before you deploy its Worker.

1. Take a backup, test restoring it and note the current Worker version so you can return to it with `npx wrangler rollback`.
2. Review the new files in `migrations/`, then run `npx wrangler d1 migrations apply DB --remote`.
3. Run `npm run build`, then `npx wrangler deploy`.
4. Run the checks in [Check the deployment](#check-the-deployment).

This order matters for `migrations/0003_retained.sql`. It creates a per-workspace message counter, fills it once by counting the emails already stored and keeps it current on every insert and delete. A Worker from this release reads that counter in `prepare`, so deploying the Worker first makes `prepare` fail until the migration runs. The backfill counts every stored email in one statement, so on a large database apply it at a quiet time. A Worker from an earlier release still runs against the migrated database, which keeps `npx wrangler rollback` available.

If an upgrade fails, stop sending prepared emails, restore a matching database and Worker pair, then compare against your own send records. Never resend email to fill gaps in tracking data.

### Rotating secrets

| Secret | Effect of rotating |
| --- | --- |
| `API_TOKEN` | Every agent and script needs the new value. Emails already sent keep working because tracking URLs carry no token. Rotate immediately if you suspect a leak. |
| `WEBHOOK_SECRET` | Update your receiver at the same time, or it rejects events signed with the new secret. |
| A `DASHBOARD_USERS` record | Ends that person's sessions. Other records are unaffected. |
| `APP_ORIGIN` | Ends every dashboard session. Agents need the new `METER_URL`. |
| `TRACK_ORIGIN` | Breaks tracking in every email already sent. Avoid changing it. |
