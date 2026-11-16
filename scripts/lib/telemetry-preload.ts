// Loaded with `node --import tsx --import ./scripts/lib/telemetry-preload.ts scripts/<name>.ts` (see package.json),
// so OpenTelemetry starts before the script imports pg or the AWS SDK and their calls are traced.
// Without OTEL_EXPORTER_OTLP_ENDPOINT this only sets the log service name.
import { register } from "node:module";
import { basename } from "node:path";
import { readObservabilityConfig } from "../../src/config/observability";
import type { ServiceName } from "../../src/server/observability/names";

const script = basename(process.argv[1] ?? "job", ".ts");
const service: ServiceName = script === "ai-worker" ? "entrello-ai-worker" : script === "deliver-email" ? "entrello-email-worker" : `entrello-job-${script}`;
process.env.OTEL_SERVICE_NAME ??= service;
// ESM imports of CommonJS packages (pg, the AWS SDK) are only visible to instrumentation through this hook.
if (readObservabilityConfig().telemetryEnabled) register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);
const { startTelemetry, handleProcessErrors } = await import("../../src/server/observability/telemetry");
const telemetry = startTelemetry(service);
handleProcessErrors(telemetry, { exitOnUncaught: true });

// Scripts end when their work is done; flush what is pending first (analytics totals, then telemetry).
let flushed = false;
process.on("beforeExit", () => {
  if (flushed) return;
  flushed = true;
  void (async () => {
    const { flushAnalytics } = await import("../../src/server/analytics/track");
    const { flushFunnel } = await import("../../src/server/beta/funnel");
    await Promise.allSettled([flushAnalytics(), flushFunnel()]);
    await telemetry.shutdown();
  })();
});
