import { z } from "zod";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const message = { ref: id };
export const tools = {
  prepare: {
    description:
      "Reserve an opaque send reference and get ordered links and optional pixel. Optionally set hostname to a verified tracker DNS name. Never pass addresses or email text.",
    schema: z.strictObject({
      ...message,
      campaign: id,
      hostname: z
        .string()
        .max(253)
        .toLowerCase()
        .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
        .optional(),
      prospect: id.optional(),
      mode: z.enum(["full", "pixel", "none", "experiment"]).optional(),
      links: z
        .array(
          z.strictObject({
            url: z.string().url(),
            direct: z.boolean().optional(),
          }),
        )
        .max(10)
        .optional(),
    }),
  },
  sent: {
    description: "Confirm an actual send by reference. Does not send mail.",
    schema: z.strictObject(message),
  },
  activity: {
    description: "Get message state and up to 100 events by reference.",
    schema: z.strictObject({
      ...message,
      offset: z.number().int().nonnegative().optional(),
    }),
  },
  stats: {
    description:
      "Get open, click and site activity rates, conversions, suspected automation and recent events by campaign, send date and tracking group.",
    schema: z.strictObject({
      campaign: id.optional(),
      days: z.number().int().min(0).max(365).optional(),
    }),
  },
  reply: {
    description:
      "Optionally attach an agent-classified reply outcome for tracking experiments. Omit message contents.",
    schema: z.strictObject({ ...message, positive: z.boolean() }),
  },
};
export async function call(name, args) {
  if (!Object.hasOwn(tools, name)) throw Error("Unknown tool");
  const data = tools[name].schema.parse(args);
  const base = new URL(process.env.METER_URL || "http://127.0.0.1:8787");
  if (
    (base.protocol !== "https:" &&
      !(base.protocol === "http:" && base.hostname === "127.0.0.1")) ||
    base.username ||
    base.password
  )
    throw Error("Use HTTPS or local loopback");
  if (base.pathname !== "/" || base.search || base.hash)
    throw Error(
      "Set METER_URL to the API origin without a path, query or fragment",
    );
  const key = process.env.METER_TOKEN;
  if (!key) throw Error("Set METER_TOKEN");
  const read = name === "activity" || name === "stats";
  const route =
    name === "stats" || name === "prepare"
      ? name
      : "messages/" + data.ref + (read ? "" : "/" + name);
  const url = new URL("/v1/" + route, base);
  if (read)
    for (const [k, v] of Object.entries(data))
      if (k !== "ref") url.searchParams.set(k, String(v));
  const headers = {
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
  };
  if (name === "prepare") {
    const hostname = data.hostname ?? process.env.METER_HOST;
    if (hostname) headers["Meter-Host"] = hostname.toLowerCase();
    delete data.hostname;
  }
  const res = await fetch(url, {
    method: read ? "GET" : "POST",
    headers,
    body: read
      ? undefined
      : JSON.stringify(
          name === "prepare"
            ? data
            : name === "reply"
              ? { positive: data.positive }
              : {},
        ),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  let result;
  try {
    result = await res.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw Error(
      `HTTP ${res.status}: expected a JSON response from the tracking API`,
    );
  }
  if (!res.ok)
    throw Error(
      res.status + " " + (result?.error || "Tracking API request failed"),
    );
  return result;
}
