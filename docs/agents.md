# Agent integration

This guide connects an agent, or a script, that already sends email through your mailbox. Outreach Meter adds tracking to the email before it goes out and answers questions about opens and clicks afterwards. Sending stays with your mailbox tool.

## Before you start

- Run `npm ci` in this directory. The CLI and MCP server use its `node_modules`.
- Set `METER_URL` to the `APP_ORIGIN` of your copy, for example `http://127.0.0.1:8787` locally or `https://meter.example` when deployed. Use the origin only, with no path, query or fragment. The clients refuse a value such as `https://meter.example/v1`. Without `METER_URL`, the clients use `http://127.0.0.1:8787`.
- Set `METER_TOKEN` to the API token. Locally it is `API_TOKEN` in `.dev.vars`. On a deployed copy it is the secret you set during [deployment](deployment.md).

Both clients only talk to HTTPS URLs or to plain HTTP on 127.0.0.1, refuse redirects and send the token only to `METER_URL`. The token can read and delete all tracking data, so load it from a secret store and keep it out of prompts, tool arguments and transcripts.

## CLI

`bin/meter.mjs` takes a tool name and one JSON object, and prints the result as JSON.

Prepare the email before you write it.

```sh
node bin/meter.mjs prepare '{"ref":"m72","campaign":"pilot","links":[{"url":"https://guide.example/brief"}]}'
```

Put the returned links and image in the email and send it with your mailbox tool. Run `sent` only after the provider has accepted that email, for example when its API returned a message ID or SMTP accepted the message. If the send failed or you are unsure it went out, do not run `sent`.

```sh
node bin/meter.mjs sent '{"ref":"m72"}'
```

Read the result back at any time.

```sh
node bin/meter.mjs activity '{"ref":"m72"}'
node bin/meter.mjs stats '{"campaign":"pilot","days":30}'
```

On failure the CLI prints the HTTP status and error message to stderr, such as `409 Reference already used for different input or tracker`, and exits with status 1. `node bin/meter.mjs --help` lists the tool names.

If a request fails or times out, check the state before doing anything else.

- **`prepare` failed.** Run it again with exactly the same JSON. It returns the same links. A 409 means the `ref` was already used with different input, so prepare the email again with a new random `ref`.
- **`sent` failed after a successful send.** Run `activity` for the `ref`. If `state` is `preview`, run `sent` again. Repeating it is safe. If `state` is `sent`, the first call worked.
- **Never resend the email** because a tracking call failed. The email already went out, and a second copy would reach the recipient twice.

## MCP server

`bin/mcp.mjs` is a stdio MCP server with the same five tools. Many MCP clients start servers with a reduced environment, so the reliable setup is a small launcher that sets the variables and reads the token from your secret store. This one uses the macOS Keychain. On Linux, `secret-tool lookup` does the same job.

```sh
#!/bin/sh
export METER_URL="https://meter.example"
export METER_TOKEN="$(security find-generic-password -s outreach-meter -w)"
exec node /absolute/path/to/outreach-meter/bin/mcp.mjs
```

Save it somewhere such as `~/bin/outreach-meter-mcp`, make it executable with `chmod +x` and register it with your client. For Claude Code, this adds it for every project.

```sh
claude mcp add --scope user outreach-meter -- ~/bin/outreach-meter-mcp
```

Clients configured with JSON use a stdio entry.

```json
{
  "mcpServers": {
    "outreach-meter": { "command": "/absolute/path/to/outreach-meter-mcp" }
  }
}
```

Tool results are JSON text. When a call fails, the result has `isError` set and the text holds the error message, so check `isError` before parsing.

To give the agent the workflow rules, install this whole directory as a skill so that [SKILL.md](../SKILL.md) can find `bin/` and `docs/`. For Claude Code, link it into `~/.claude/skills/outreach-meter`. Other agents that read `SKILL.md` files use their own skills folder.

## Tools

| Tool | Input | Returns |
| --- | --- | --- |
| `prepare` | `ref`, `campaign`, optional `links`, `mode`, `prospect` and `hostname` | Tracked links in the same order, `pixel` URL or null, and the message state |
| `sent` | `ref` | The message with `sent` set. Repeating it changes nothing. |
| `activity` | `ref`, optional `offset` | The message and up to 100 events, newest first. Pass `offset: 100` for the next page. |
| `stats` | Optional `campaign`, optional `days` from 0 to 365 | Rates and counts by campaign and tracking group, by UTC send day, and the latest 100 events |
| `reply` | `ref`, `positive` as true or false | The message with its reply outcome |

References, campaigns and prospects are opaque IDs of 1 to 80 letters, digits, underscores or hyphens. Links are public HTTPS URLs, at most ten per email. The [HTTP API reference](api.md) lists every field and error.

## Send a tracked email

1. **Pick a reference.** Generate a random `ref` for each email and store the mapping from `ref` to recipient and thread in your own local records. Outreach Meter never sees who the email went to, so this mapping is how you put names to results later.
2. **Prepare.** Call `prepare` once with the `ref`, the campaign and the links in the order they appear in the email. If the call fails or times out, repeat it with exactly the same input. The same input returns the same URLs. Different input for an existing `ref` returns 409.
3. **Write the email.** Replace each link with the tracked URL at the same index. HTML-escape URLs inside attributes. If `pixel` is not null, add it as a 1 by 1 image, for example `<img src="PIXEL_URL" width="1" height="1" alt="">`. If `pixel` is null, leave the image out. [examples/prepare.mjs](../examples/prepare.mjs) renders a complete sample.
4. **Send.** Send the email with your normal mailbox tool.
5. **Confirm.** After the provider accepts the email, call `sent` with the same `ref`. If the send failed, do not call `sent`. Delete the reference or leave it unsent. Unsent emails show up as `previews` in stats and never count in rates.
6. **Read results.** Use `activity` for one email and `stats` for a campaign.

A `prepare` response looks like this. The tokens in the URLs are random for every email.

```json
{
  "ref": "m72",
  "campaign": "pilot",
  "arm": "full",
  "mode": "full",
  "links": ["https://meter.example/c/4f1d0c9a7b2e4e6f8a3b5c7d9e1f2a4b-0"],
  "pixel": "https://meter.example/p/9b8a7c6d5e4f40312a1b2c3d4e5f6a7b.gif",
  "state": "preview",
  "created": 1798000000000,
  "sent": null,
  "replied": null,
  "positive": null
}
```

Plain text emails can use the tracked links but cannot carry the image, so they never record opens. A plain text email prepared in `full` mode still counts in `openEligible` and lowers the open rate. Put plain text sends in their own campaign so their numbers stay apart from HTML sends.

## Tracking modes

`mode` controls what an email gets. The default is `full`.

| Mode | Image | Links |
| --- | --- | --- |
| `full` | Tracking image | Tracked redirects, or direct site links |
| `pixel` | Tracking image | Your original URLs |
| `none` | None | Your original URLs |
| `experiment` | Decided per prospect | Decided per prospect |

Use `none` for anyone who asked not to be tracked. The email still counts as sent and stays out of the open and click denominators. Use `pixel` when you want opens but plain links.

On a copy you deploy yourself, a link with `"direct": true` goes straight to a page on your own website with an added `om` parameter, instead of through a redirect. It only counts when that site's hostname is in `SITE_HOSTS` and the page reports a visit or conversion with the script in [examples/site.js](../examples/site.js), after the visitor consents. Direct links never count as clicks.

## Tracking hostname

`prepare` accepts an optional `hostname`, and `METER_HOST` sets a default for it. The clients send it as the `Meter-Host` header. A self-hosted copy has one tracking hostname, the one in `TRACK_ORIGIN`, and rejects any other value with 403. Setting it is a check that links will use the hostname you expect. Leave both unset locally, because 127.0.0.1 is not a valid hostname for this option. Keep `METER_URL` pointed at the API either way.

## Experiments

An experiment compares replies across three groups. Each prospect is assigned to one of them.

- `none` gets no image and plain links.
- `pixel` gets the image and plain links.
- `full` gets the image and tracked links.

Prepare each email with `"mode":"experiment"` and a stable `prospect` ID. The assignment is a keyed hash of the campaign and prospect, so the same prospect gets the same group for every follow-up in that campaign. The key lives in the database, so keep it in your backups. You cannot choose or change a group.

To keep the comparison fair, use the same copy, link order, audience selection and follow-up window across groups, and include at least one link so `pixel` and `full` differ. Prepare opted-out prospects with `"mode":"none"` instead, which keeps them outside the experiment groups.

Replies are reported by the agent. After reading a reply in the mailbox, call `reply` with the `ref` and whether it was positive. It works only after `sent`. A later `true` upgrades an earlier `false`, and a later `false` never downgrades. Outreach Meter stores the yes or no and never sees the reply.

Compare `positiveRate` by group in `stats` after every group has had the same time to reply. `positiveRate` uses all confirmed sends as its denominator, including untracked ones. With few replies, uneven group sizes or several emails per prospect, a difference between groups can easily be chance. The dashboard does not test significance and cannot show deliverability.
