import { api, track } from "./meter.ts";
import { webhookEndpoint } from "./hooks.ts";
import { auth, browserWorkspace } from "./session.ts";
import {
  assets,
  authorize,
  check,
  handle,
  host,
  origin,
  type Env,
} from "./common.ts";
export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    return handle(async () => {
      const url = new URL(req.url);
      const scope = {
        tenant: "default",
        origin: origin(env.TRACK_ORIGIN || env.APP_ORIGIN),
        sites: env.SITE_HOSTS?.split(",").filter(Boolean).map(host) ?? [],
        limit: 1000000,
        hook: env.WEBHOOK_URL
          ? { url: env.WEBHOOK_URL, secret: env.WEBHOOK_SECRET || "" }
          : undefined,
      };
      if (/^\/(p|c|site)\//.test(url.pathname))
        return track(req, env.DB, scope, ctx);
      check(url.origin === origin(env.APP_ORIGIN), 404, "Unknown host");
      if (url.pathname.startsWith("/auth/")) return auth(req, env, ["default"]);
      if (url.pathname.startsWith("/v1/")) {
        check(
          !url.origin.startsWith("https:") ||
            env.API_TOKEN !== "synthetic-local-only-change-me-987654321",
          503,
          "Replace the local API token",
        );
        if (req.headers.has("Authorization"))
          await authorize(req, env.API_TOKEN);
        else {
          check(
            (await browserWorkspace(req, env)) === scope.tenant,
            401,
            "Sign in required",
          );
          check(
            req.method === "GET" ||
              (req.method === "POST" && url.pathname === "/v1/prepare"),
            403,
            "Agent credential required",
          );
        }
        const requested = req.headers.get("Meter-Host");
        if (scope.hook) webhookEndpoint(scope.hook);
        check(
          requested === null ||
            host(requested) === new URL(scope.origin).hostname,
          403,
          "Unknown tracker hostname",
        );
        return api(req, env.DB, scope, ctx);
      }
      return assets(req, env);
    });
  },
};
