#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { call, tools } from "./client.mjs";
const server = new McpServer({ name: "outreach-meter", version: "0.1.0" });
for (const [name, { description, schema }] of Object.entries(tools)) {
  server.registerTool(
    name,
    { description, inputSchema: schema },
    async (args) => {
      try {
        return {
          content: [
            { type: "text", text: JSON.stringify(await call(name, args)) },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: error.message }],
        };
      }
    },
  );
}
await server.connect(new StdioServerTransport());
