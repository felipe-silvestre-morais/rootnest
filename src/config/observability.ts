// Telemetry settings shared by the web server, the workers and the scheduled jobs.
// OpenTelemetry exporters read the standard OTEL_* variables themselves (endpoint, headers);
// this file decides whether to start telemetry at all and keeps Entrello's own switches in one place.
export type AnalyticsSinkName = "postgres" | "otel" | "console";
export type LogLevel = "debug" | "info" | "warn" | "error";

export type ObservabilityConfig = {
  environment: string;
  version: string;
  telemetryEnabled: boolean;
  traceRatio: number;
  metricIntervalMs: number;
  logLevel: LogLevel;
  analyticsSinks: AnalyticsSinkName[];
  problem: string | null;
};

const levels: LogLevel[] = ["debug", "info", "warn", "error"];
const sinks: AnalyticsSinkName[] = ["postgres", "otel", "console"];

export function readObservabilityConfig(env: Record<string, string | undefined> = process.env): ObservabilityConfig {
  const environment = env.APP_ENV ?? env.NODE_ENV ?? "development";
  const problems: string[] = [];
  const ratio = env.OTEL_TRACES_SAMPLER_ARG === undefined ? 1 : Number(env.OTEL_TRACES_SAMPLER_ARG);
  if (!(ratio >= 0 && ratio <= 1)) problems.push("OTEL_TRACES_SAMPLER_ARG must be between 0 and 1.");
  const interval = env.OTEL_METRIC_EXPORT_INTERVAL === undefined ? 30_000 : Number(env.OTEL_METRIC_EXPORT_INTERVAL);
  if (!(interval >= 1000)) problems.push("OTEL_METRIC_EXPORT_INTERVAL must be at least 1000 (milliseconds).");
  const level = (env.LOG_LEVEL ?? "info").toLowerCase() as LogLevel;
  if (!levels.includes(level)) problems.push("LOG_LEVEL must be debug, info, warn or error.");
  const requested = (env.ANALYTICS_SINKS ?? "postgres,otel").split(",").map(value => value.trim()).filter(Boolean);
  const unknown = requested.filter(value => !sinks.includes(value as AnalyticsSinkName));
  if (unknown.length) problems.push(`ANALYTICS_SINKS has unknown sinks: ${unknown.join(", ")}.`);
  if (environment !== "development" && requested.includes("console")) problems.push("The console analytics sink is for development only.");
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  return {
    environment,
    version: env.APP_VERSION ?? env.GIT_SHA ?? "dev",
    telemetryEnabled: Boolean(endpoint) && env.OTEL_SDK_DISABLED !== "true" && env.VITEST === undefined,
    traceRatio: Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 1,
    metricIntervalMs: Number.isFinite(interval) && interval >= 1000 ? interval : 30_000,
    logLevel: levels.includes(level) ? level : "info",
    analyticsSinks: requested.filter((value): value is AnalyticsSinkName => sinks.includes(value as AnalyticsSinkName) && (value !== "console" || environment === "development")),
    problem: problems.length ? problems.join(" ") : null
  };
}
