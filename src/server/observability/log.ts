import pino from "pino";
import { trace } from "@opentelemetry/api";
import { readObservabilityConfig } from "@/config/observability";
import { actorForTrace, logContext, type ContextField } from "./context";
import { counter } from "./metrics";
import { logEvents, type LogEvent } from "./names";
import { safeError, scrub } from "./redact";

// Structured JSON logs on stdout. Locally start-local.ps1 tees them into logs/*.log, where the collector picks
// them up; in production the container log driver ships them. Only primitives are accepted as fields, so request
// bodies, rows or headers can't be logged by accident, and every string passes the scrubber.
export type LogFields = Record<string, ContextField>;
export interface Logger {
  debug(event: LogEvent, fields?: LogFields): void;
  info(event: LogEvent, fields?: LogFields): void;
  warn(event: LogEvent, fields?: LogFields): void;
  error(event: LogEvent, error?: unknown, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

const blocked = /(^|_)(email|name|password|token|secret|cookie|authorization|ip|address|query|q|prompt|text|body)$/i;
function clean(fields: LogFields | undefined) {
  const result: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (value === undefined || blocked.test(key)) continue;
    result[key] = typeof value === "string" ? scrub(value) : value;
  }
  return result;
}

let base: pino.Logger | undefined;
let service = process.env.OTEL_SERVICE_NAME ?? "entrello";
export function setLogService(name: string) { service = name; base = undefined; }

function root() {
  if (!base) {
    const config = readObservabilityConfig();
    base = pino({
      level: process.env.VITEST && !process.env.LOG_LEVEL ? "silent" : config.logLevel,
      messageKey: "msg",
      base: { service, version: config.version, env: config.environment },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: label => ({ level: label }) },
      mixin() {
        const span = trace.getActiveSpan()?.spanContext();
        const traceId = span && span.traceId !== "00000000000000000000000000000000" ? span.traceId : undefined;
        const actor = actorForTrace(traceId);
        return { ...logContext(), ...(traceId ? { trace_id: traceId, span_id: span!.spanId } : {}), ...(actor ? { actor_ref: actor.ref, actor_role: actor.role } : {}) };
      }
    });
  }
  return base;
}

const records = counter("entrello.log.records", "{record}");

function make(bound: LogFields): Logger {
  const write = (level: "debug" | "info" | "warn" | "error", event: LogEvent, fields: Record<string, unknown>) => {
    if (level === "warn" || level === "error") records.add(1, { level, event });
    try { root()[level]({ event, ...clean(bound), ...fields }, logEvents[event]); }
    catch { /* Logging must never break the work that called it. */ }
  };
  return {
    debug: (event, fields) => write("debug", event, clean(fields)),
    info: (event, fields) => write("info", event, clean(fields)),
    warn: (event, fields) => write("warn", event, clean(fields)),
    error: (event, error, fields) => write("error", event, { ...clean(fields), ...(error === undefined ? {} : safeError(error)) }),
    child: fields => make({ ...bound, ...fields })
  };
}

export const log: Logger = make({});
