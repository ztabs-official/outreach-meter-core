# Agent integration

Set METER_URL to the application origin and inject METER_TOKEN into the local process from a secret store. The CLI accepts one JSON object and writes JSON to stdout. Errors go to stderr and return a nonzero exit status. Both clients refuse redirects and plaintext remote URLs.

```sh
node bin/meter.mjs prepare '{"ref":"m72","campaign":"pilot","prospect":"p9","mode":"experiment","links":[{"url":"https://guide.example/brief"}]}'
node bin/meter.mjs activity '{"ref":"m72"}'
node bin/meter.mjs stats '{"campaign":"pilot","days":30}'
```

## Stdio

Launch `node bin/mcp.mjs` from the installation directory or configure an absolute path in your MCP client. Pass the two environment variables securely. For clients that inherit the environment, a server entry looks like this.

```json
{
  "mcpServers": {
    "outreach-meter": {
      "command": "node",
      "args": ["/absolute/path/to/bin/mcp.mjs"]
    }
  }
}
```

The five tools use the same objects as the CLI. prepare accepts the [API body](api.md). sent and activity take ref, activity optionally accepts offset. reply takes ref and positive. stats takes optional campaign and days. Results are serialized JSON text. Check isError before parsing. Keep credentials out of tool arguments and transcripts.

Both clients also accept an optional `hostname` argument on prepare, for example `{"ref":"m73","campaign":"pilot","hostname":"go.example"}`. Set `METER_HOST` to supply a default DNS name. An explicit argument takes precedence. The clients send the name in the Meter-Host header and send credentials only to METER_URL. Use a verified tracker and keep the selection stable across retries. Omit both options for the configured default.

## Local workflow

1. Allocate a random ref per intended message and keep its mailbox association in your own private local store. Preserve the prospect ID across follow-ups within a campaign. Supply only generic HTTPS links. Never include addresses, subjects, content or mailbox tokens.
2. Use prepare once per ref and reuse its response or retry unchanged. Substitute the returned links by index, HTML-escape attributes and omit the image entirely for null pixel. [The example](../examples/prepare.mjs) renders a complete sample locally to stdout. It uses the sample SITE_HOSTS setting. Preview traffic is ignored until confirmation.
3. The mailbox owner handles actual transmission separately. Only after confirmation call sent with the original ref. Use activity for a message timeline and stats for campaign open, click and direct site activity rates. Report conversions and suspected automation separately. No reply data is required.
4. For an experiment, hold copy, destination order, audience selection and observation window steady across arms. Include at least one link to make all treatments distinct. Assignment uses a database-seeded HMAC of workspace, campaign and prospect, mapped into three groups. Preserve that seed in backups. Do not choose an arm after seeing results. Use mode none to honor a tracking opt-out outside the trial.
5. For an experiment with reply reporting enabled by the operator, classify replies locally. Call reply with just the ref and a boolean. A later true upgrades an earlier false. Compare positive counts and rates by group after equal follow-up time. Repeated sends cluster by prospect. Few replies, unequal group sizes and different follow-up windows limit inference. Do not claim deliverability or causal effects from this dashboard.
