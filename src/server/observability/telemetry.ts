import { diag, DiagLogLevel } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, ParentBasedSampler, TraceIdRatioBasedSampler } from "@opentelemetry/sdk-trace";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { UndiciInstrumentation } from "@opentelemetry/instrumentation-undici";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import { AwsInstrumentation } from "@opentelemetry/instrumentation-aws-sdk";
import { RuntimeNodeInstrumentation } from "@opentelemetry/instrumentation-runtime-node";
import { HostMetrics } from "@opentelemetry/host-metrics";
import { readObservabilityConfig } from "@/config/observability";
import { log, setLogService } from "./log";
import { bindGauges, gauge } from "./metrics";
import type { ServiceName } from "./names";
import { PrivacySpanProcessor } from "./privacy";

export type Telemetry = { enabled: boolean; shutdown(): Promise<void> };
const started = new Map<string, Telemetry>();

/**
 * Starts OpenTelemetry for one process: traces and metrics exported over OTLP/HTTP to the collector named by
 * OTEL_EXPORTER_OTLP_ENDPOINT (OTEL_EXPORTER_OTLP_HEADERS carries a vendor token when there is one).
 * Without an endpoint nothing is exported, and logs still print. Safe to call twice.
 */
export function startTelemetry(service: ServiceName): Telemetry {
  const existing = started.get("sdk");
  if (existing) return existing;
  setLogService(service);
  const config = readObservabilityConfig();
  if (config.problem) log.warn("config.invalid", { setting: "observability", problem: config.problem });
  if (!config.telemetryEnabled) {
    const off: Telemetry = { enabled: false, shutdown: async () => {} };
    started.set("sdk", off);
    return off;
  }
  diag.setLogger({
    error: () => log.warn("telemetry.export_failed"), warn: () => {}, info: () => {}, debug: () => {}, verbose: () => {}
  }, DiagLogLevel.ERROR);
  const sdk = new NodeSDK({
    autoDetectResources: false,
    resource: resourceFromAttributes({
      "service.name": service,
      "service.namespace": "rootnest",
      "service.version": config.version,
      "deployment.environment.name": config.environment,
      "service.instance.id": `${process.pid}`
    }),
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(config.traceRatio) }),
    spanProcessors: [new PrivacySpanProcessor(), new BatchSpanProcessor({ exporter: new OTLPTraceExporter() })],
    metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter(), exportIntervalMillis: config.metricIntervalMs })],
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: request => /^\/(api\/health|_next\/static|favicon)/.test(request.url ?? ""),
        // Exports to the collector itself are not worth tracing.
        ignoreOutgoingRequestHook: request => String(request.port ?? "") === "4318" || String(request.path ?? "").startsWith("/v1/")
      }),
      new UndiciInstrumentation(),
      new PgInstrumentation({ enhancedDatabaseReporting: false, requireParentSpan: true, ignoreConnectSpans: true }),
      new AwsInstrumentation({ suppressInternalInstrumentation: true }),
      // monitoringPrecision is the event-loop delay sampling resolution in ms; 10 is the library default.
      new RuntimeNodeInstrumentation({ monitoringPrecision: 10 })
    ]
  });
  sdk.start();
  new HostMetrics({ name: "rootnest-host" }).start();
  const startTime = Date.now() / 1000;
  gauge("rootnest.process.start_time", "s", () => [[startTime]], "When this process started (crash loops show as frequent changes).");
  bindGauges();
  let stopping: Promise<void> | undefined;
  const telemetry: Telemetry = { enabled: true, shutdown: () => (stopping ??= sdk.shutdown().catch(() => {})) };
  started.set("sdk", telemetry);
  log.info("telemetry.started", { trace_ratio: config.traceRatio, metric_interval_ms: config.metricIntervalMs });
  return telemetry;
}

/**
 * Logs crashes and promise rejections for long-running processes. Workers exit after an uncaught exception
 * (start-local.ps1 and the container platform restart them) but only once telemetry has flushed.
 */
export function handleProcessErrors(telemetry: Telemetry, options: { exitOnUncaught: boolean }) {
  process.on("unhandledRejection", reason => log.error("process.unhandled_rejection", reason));
  if (!options.exitOnUncaught) {
    // The web server keeps Node's own crash behaviour; the monitor hook only observes it.
    process.on("uncaughtExceptionMonitor", error => log.error("process.uncaught_exception", error));
    return;
  }
  process.on("uncaughtException", error => {
    log.error("process.uncaught_exception", error);
    void telemetry.shutdown().finally(() => process.exit(1));
  });
}
