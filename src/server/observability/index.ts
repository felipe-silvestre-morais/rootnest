// The one import app code needs: import { log, counter, histogram, ... } from "@/server/observability".
// Telemetry start-up (telemetry.ts) is imported separately by src/instrumentation.node.ts and the worker preload,
// so pages and tests never load the SDK.
export { log, type Logger, type LogFields } from "./log";
export { counter, upDownCounter, histogram, gauge, timed, secondsBuckets, slowSecondsBuckets, type MetricAttributes } from "./metrics";
export { withLogContext, noteActor, actorRef } from "./context";
export { safeError, scrub, pathOnly } from "./redact";
