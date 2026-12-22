---
name: outreach-meter
description: Add open and click tracking to emails the user sends from their own mailbox, confirm sends, and report open rates, click rates, website visits and suspected automation by campaign or for one email. Use when preparing a tracked email, after a send succeeds, or when the user asks who opened or clicked.
---

# Outreach Meter

Use the `outreach-meter` MCP tools when they are available. Otherwise run `node bin/meter.mjs <tool> '<json>'` from this skill's directory. Both need `METER_URL` and `METER_TOKEN` in the environment. Field details are in `docs/agents.md` and `docs/api.md`.

Outreach Meter never sends email and never reads the mailbox. Send with the user's normal mailbox tool.

## Keep private data out

- Never pass email addresses, names, subjects, message text, mailbox credentials or the API token in any tool argument.
- Use a new random `ref` for each email. Keep the mapping from `ref` to recipient and thread in local records only. Use opaque `campaign` and `prospect` IDs.
- Use generic HTTPS link URLs. Do not add personal data to paths or query strings.

## Track an email

1. Call `prepare` with `ref`, `campaign` and the links in the order they appear in the email. Add `prospect` and `"mode":"experiment"` only for an experiment. Use `"mode":"none"` for anyone who asked not to be tracked.
2. If `prepare` fails or times out, retry with exactly the same input. Never change the input for a `ref` that already exists. If the user chose a tracking hostname, pass it as `hostname` and keep it the same on retries.
3. Write the email using the returned `links` by index, HTML-escaped inside attributes. If `pixel` is not null, add `<img src="PIXEL" width="1" height="1" alt="">`. If it is null, add no image.
4. Send through the mailbox tool.
5. Call `sent` with the same `ref` only after the provider accepted the email. If the send failed, do not call `sent`.

Emails sent without these steps are not tracked. Plain text emails can use tracked links but never record opens.

## Report results

- Use `activity` for one email and `stats` for a campaign. Map refs back to recipients from local records.
- Each rate counts an email once. Use `openEligible`, `clickEligible` and `siteEligible` as the denominators for `openRate`, `clickRate` and `siteRate`.
- Report `suspected` events separately and never add them to human counts. Mail services that load images through a proxy can make real opens appear as suspected.
- Report conversions separately from visits.
- Describe opens and clicks as signals. A security scanner can click a link and a privacy feature can load the image, so neither proves a person read the email.

## Replies

Only call `reply` when the user wants reply outcomes recorded, usually for an experiment. Classify the reply locally, then pass `ref` and `positive` as true or false. It works only after `sent`. Compare `positiveRate` by group only after every group had the same time to reply, and say when group sizes or reply counts are too small to support a conclusion.
