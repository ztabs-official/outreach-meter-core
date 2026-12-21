---
name: outreach-meter
description: Track email opens and link clicks by opaque reference. Report open and click rates, website activity, conversions and suspected automation.
---

Use the local Outreach Meter MCP server or the CLI in bin/. Read docs/agents.md and docs/api.md for the exact inputs.

- Keep addresses, names, email HTML, subjects, bodies, mailbox credentials and local joins out of tool calls. Use opaque stable IDs and generic HTTPS destinations.
- Call prepare with ref, campaign and ordered links. For experiment include mode and stable prospect. Reuse the same ref and inputs for retries. Honor opt-outs.
- Render escaped links locally in order. Include a 1 by 1 image only if pixel is non-null. Do not access a mailbox or send anything.
- Call sent only on explicit confirmation of transmission. Handle reply classification in the sending workflow. Only use reply when the user wants to share a confirmed outcome for an experiment.
- For a specific verified tracker, set hostname on prepare and reuse it on retries. Keep METER_URL pointed at the API.
- Query activity or stats. Separate suspected automation. Use openEligible, clickEligible and siteEligible as the respective denominators. Report conversions separately. Only compare agent-reported positive replies for opted-in experiments, including controls.
