#!/usr/bin/env node
import { call, tools } from "./client.mjs";
const [, , name, raw = "{}"] = process.argv;
if (!name || name === "--help") {
  console.log("meter <" + Object.keys(tools).join("|") + "> '[JSON object]'");
} else {
  try {
    console.log(JSON.stringify(await call(name, JSON.parse(raw)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
