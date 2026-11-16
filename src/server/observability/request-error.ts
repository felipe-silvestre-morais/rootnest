import { log } from "./log";
import { counter } from "./metrics";

const unhandled = counter("entrello.http.unhandled_errors", "{error}", "Uncaught errors in pages, route handlers and server actions.");

type RequestInfo = { path: string; method: string };
type ContextInfo = { routePath: string; routeType: string; renderSource?: string };

export function reportRequestError(error: unknown, request: RequestInfo, context: ContextInfo) {
  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest: unknown }).digest) : undefined;
  // The route template is logged, not the path: paths can carry search text or one-time tokens (reset links).
  // Next.js uses errors to signal redirects and not-found pages; those are not failures.
  if (digest && /^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/.test(digest)) return;
  unhandled.add(1, { route: context.routePath, route_type: context.routeType });
  log.error("http.unhandled_error", error, {
    route: context.routePath, route_type: context.routeType, render_source: context.renderSource,
    method: request.method, digest
  });
}
