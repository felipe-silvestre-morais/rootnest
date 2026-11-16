// Every log event and metric Entrello emits. Dashboards and alert rules (observability/) refer to these names,
// so add new ones here rather than inventing strings at the call site.

// Each event has one fixed, human-readable message. Details go in typed fields, never in the message.
export const logEvents = {
  "http.unhandled_error": "A page or API request failed with an unexpected error.",
  "api.operation_failed": "A studio or media operation failed. Private details were not logged.",
  "auth.operation_failed": "An authentication operation could not complete.",
  "auth.rate_limited": "A rate limit stopped repeated requests.",
  "email.queue_failed": "An account email could not be queued. Check the email outbox; private details were not logged.",
  "email.delivery_delayed": "An account email is delayed. Check SMTP delivery; private message details were not logged.",
  "email.delivery_failed": "An account email failed after every retry.",
  "email.local_delivery_failed": "Local account email delivery needs attention.",
  "db.connection_interrupted": "Database connection interrupted.",
  "db.slow_transaction": "A database transaction was slow.",
  "db.pool_saturated": "Requests are waiting for a database connection.",
  "health.ready_failed": "Readiness check failed: database or storage unavailable.",
  "storage.operation_failed": "A storage operation failed. Object details were not logged.",
  "media.cleanup_delayed": "Asset cleanup delayed. Retry the cleanup worker; object details were not logged.",
  "render.store_failed": "A lesson render could not be stored. It was delivered without caching; cleanup reclaims any partial object.",
  "voice.provider_failed": "The read-aloud provider failed. The text was not logged.",
  "ai.config_problem": "The AI pilot is not configured.",
  "ai.disabled": "AI pilot is switched off (AI_PILOT_ENABLED is not true). No requests were processed.",
  "ai.request_failed": "An AI pilot request failed unexpectedly. Prompt details were not logged.",
  "blog.ai_draft_failed": "The blog's AI writer could not draft a post. The request was not logged.",
  "ai.requests_processed": "AI pilot requests were processed.",
  "worker.started": "A background worker started.",
  "worker.stopped": "A background worker stopped.",
  "worker.loop_failed": "A background worker loop failed and will retry.",
  "job.completed": "A scheduled job completed.",
  "job.failed": "A scheduled job failed.",
  "process.unhandled_rejection": "A promise was rejected and nothing handled it.",
  "process.uncaught_exception": "An exception was not caught; the process will exit.",
  "analytics.flush_failed": "Some analytics totals could not be recorded. No visitor details were kept.",
  "analytics.event": "A product analytics event (development console sink).",
  "analytics.rejected":"An analytics event had fields outside its catalogue and they were dropped.",
  "telemetry.started": "Telemetry export started.",
  "telemetry.export_failed": "Telemetry could not be exported.",
  "config.invalid": "A configuration setting is invalid.",
  "vitals.rejected": "A web vitals report was rejected."
} as const;
export type LogEvent = keyof typeof logEvents;

// Metric names use OpenTelemetry semantic conventions where one exists, otherwise entrello.*.
// Prometheus sees them with dots turned into underscores and a unit suffix (entrello_ai_requests_total).
export const metricNames = [
  // Database client
  "entrello.db.pool.connections", "entrello.db.pool.max", "entrello.db.pool.pending",
  "entrello.db.pool.wait_time", "entrello.db.transaction.duration",
  // Web
  "entrello.http.unhandled_errors", "entrello.api.errors", "entrello.health.checks", "entrello.health.check.duration",
  "entrello.auth.requests", "entrello.rate_limit.hits", "entrello.cache.requests",
  "entrello.render.duration", "entrello.render.inflight", "entrello.render.limited",
  "entrello.storage.operation.duration", "entrello.voice.request.duration",
  "entrello.web_vitals.lcp", "entrello.web_vitals.inp", "entrello.web_vitals.cls", "entrello.web_vitals.ttfb", "entrello.web_vitals.fcp",
  // Workers and jobs
  "entrello.worker.loop.last_run", "entrello.worker.loop.failures",
  "entrello.ai.enabled", "entrello.ai.budget", "entrello.ai.requests", "entrello.ai.request.duration", "entrello.ai.provider.call.duration",
  "entrello.ai.provider.cost", "entrello.ai.tokens", "entrello.ai.attempts.uncertain",
  "entrello.email.deliveries", "entrello.email.send.duration",
  "entrello.job.last_success", "entrello.job.duration",
  // Process
  "entrello.process.start_time",
  // Logs and analytics
  "entrello.log.records", "entrello.product.events", "entrello.analytics.rejected"
] as const;
export type MetricName = typeof metricNames[number];

export type ServiceName = "entrello-web" | "entrello-ai-worker" | "entrello-email-worker" | `entrello-job-${string}`;
