import { destination, sign, check, type Scope } from "./common.ts";

export async function deliver(hook: NonNullable<Scope["hook"]>, event: object) {
  // Only operator-configured endpoints. Never follow a destination supplied by the receiver.
  const endpoint = destination(hook.url);
  check(
    !endpoint.hash && hook.secret.length >= 32,
    500,
    "Invalid hook configuration",
  );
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
