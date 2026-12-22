import { destination, sign, check, Problem, type Scope } from "./common.ts";

export function webhookEndpoint(hook: NonNullable<Scope["hook"]>) {
  try {
    const endpoint = destination(hook.url);
    check(!endpoint.hash && hook.secret?.length >= 32);
    return endpoint;
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    throw new Problem(503, "Invalid webhook configuration");
  }
}

export async function deliver(hook: NonNullable<Scope["hook"]>, event: object) {
  // Only operator-configured endpoints. Never follow a destination supplied by the receiver.
  const endpoint = webhookEndpoint(hook);
  const time = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify(event);
  const signature = await sign(hook.secret, time + "." + body);
  const res = await fetch(endpoint.href, {
    method: "POST",
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
    headers: {
      "content-type": "application/json",
      "meter-time": time,
      "meter-signature": "v1=" + signature,
    },
  });
  await res.body?.cancel();
  check(res.ok, 502, "Webhook rejected");
}
export function notify(
  ctx: ExecutionContext,
  scope: Scope,
  ref: string,
  campaign: string,
  id: string,
  kind: string,
  at: number,
  suspected = false,
  link: number | null = null,
) {
  if (scope.hook)
    ctx.waitUntil(
      deliver(scope.hook, {
        id,
        ref,
        campaign,
        kind,
        at,
        suspected,
        link,
      }).catch(() => console.error("Webhook delivery failed", id)),
    );
}
