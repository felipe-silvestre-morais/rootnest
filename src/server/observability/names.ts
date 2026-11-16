// Every log event and metric Rootnest emits. Dashboards and alert rules (observability/) refer to these names,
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

// Metric names use OpenTelemetry semantic conventions where one exists, otherwise rootnest.*.
// Prometheus sees them with dots turned into underscores and a unit suffix (rootnest_ai_requests_total).
export const metricNames = [
  // Database client
  "rootnest.db.pool.connections", "rootnest.db.pool.max", "rootnest.db.pool.pending",
  "rootnest.db.pool.wait_time", "rootnest.db.transaction.duration",
  // Web
  "rootnest.http.unhandled_errors", "rootnest.api.errors", "rootnest.health.checks", "rootnest.health.check.duration",
  "rootnest.auth.requests", "rootnest.rate_limit.hits", "rootnest.cache.requests",
  "rootnest.render.duration", "rootnest.render.inflight", "rootnest.render.limited",
  "rootnest.storage.operation.duration", "rootnest.voice.request.duration",
  "rootnest.web_vitals.lcp", "rootnest.web_vitals.inp", "rootnest.web_vitals.cls", "rootnest.web_vitals.ttfb", "rootnest.web_vitals.fcp",
  // Workers and jobs
  "rootnest.worker.loop.last_run", "rootnest.worker.loop.failures",
  "rootnest.ai.enabled", "rootnest.ai.budget", "rootnest.ai.requests", "rootnest.ai.request.duration", "rootnest.ai.provider.call.duration",
  "rootnest.ai.provider.cost", "rootnest.ai.tokens", "rootnest.ai.attempts.uncertain",
  "rootnest.email.deliveries", "rootnest.email.send.duration",
  "rootnest.job.last_success", "rootnest.job.duration",
  // Process
  "rootnest.process.start_time",
  // Logs and analytics
  "rootnest.log.records", "rootnest.product.events", "rootnest.analytics.rejected"
] as const;
export type MetricName = typeof metricNames[number];

export type ServiceName = "rootnest-web" | "rootnest-ai-worker" | "rootnest-email-worker" | `rootnest-job-${string}`;
