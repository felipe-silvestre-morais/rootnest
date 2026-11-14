import type { Instrumentation } from "next";

// Next.js calls register() once per server process before it handles requests
// (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation.node");
}

// Every uncaught error in a page, route handler or server action. The path is logged without its query string
// (Explore search text lives there) and request headers are never logged.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportRequestError } = await import("./server/observability/request-error");
  reportRequestError(error, request, context);
};
