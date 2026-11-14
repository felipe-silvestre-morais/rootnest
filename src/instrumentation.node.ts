import { handleProcessErrors, startTelemetry } from "./server/observability/telemetry";
import { flushAnalytics } from "./server/analytics/track";

const telemetry = startTelemetry("rootnest-web");
handleProcessErrors(telemetry, { exitOnUncaught: false });
// Flush the last few seconds of analytics totals and telemetry when the container stops.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => { void Promise.allSettled([flushAnalytics(), telemetry.shutdown()]); });
}
