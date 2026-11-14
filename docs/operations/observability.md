# Observability

How Rootnest reports what it is doing: logs, metrics, traces, product analytics and alerts. Everything is
OpenTelemetry, so the app never imports a vendor SDK. Production sends it to Grafana Cloud (Free tier to start);
locally the same signals go to Grafana, Prometheus, Loki and Tempo in Docker.

## What is recorded, and what never is

| Signal | Where it comes from | Where it goes |
|---|---|---|
| Logs | `log` in `src/server/observability` (pino): one JSON line per event on stdout | Loki |
| Metrics | `counter`, `histogram`, `gauge` wrappers; Node runtime and host metrics; Next.js request spans turned into request rate, errors and latency by route template; PostgreSQL statistics and the `monitoring.*` aggregate functions | Prometheus / Grafana Cloud Metrics |
| Traces | Next.js, HTTP, `pg`, `undici` and AWS SDK instrumentation | Tempo |
| Product analytics | `track()` in `src/server/analytics` | `analytics_event` table (Postgres) and the `rootnest.product.events` counter |
| Web vitals | `src/components/web-vitals.tsx` → `POST /api/vitals` | `rootnest.web_vitals.*` histograms |

Never recorded anywhere: names, emails, passwords or tokens, network addresses, user agents, query strings (Explore
search text is in `?q=`), request or response bodies, prompts, lesson text, PostgreSQL error messages or details
(they echo the failing values), object-storage keys. This is enforced three times:

1. Callers pass only event names and small fixed fields (`src/server/observability/names.ts` lists them all).
2. The wrappers drop risky keys and scrub strings (`redact.ts`, `log.ts`, `metrics.ts`), and `PrivacySpanProcessor`
   strips library span attributes (client address, user agent, full URLs, exception messages) before export.
3. The collector repeats the clean-up (`transform/privacy`) in case a library upgrade adds an attribute.

A signed-in parent appears in logs as `actor_ref` and in analytics as `analytics_event.actor_ref`: different
HMAC codes of the account id, keyed by `OBSERVABILITY_ACTOR_SECRET` (default: derived from `BETTER_AUTH_SECRET`).
They can't be reversed, and the two can't be joined. Visitors who send Global Privacy Control or Do Not Track are
not recorded by analytics or web vitals at all. The privacy page (`/privacy`) says the same in plain words; keep
them in step.

## Local: see everything on your machine

```bash
npm run obs:up
```

```bash
pwsh -File scripts/start-local.ps1 -Observability
```

The first command starts the observability containers (profile `observability` in `compose.yaml`, all bound to
127.0.0.1). The second starts the app and workers with `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`, and
their logs land in `logs/*.log`, which the collector reads. To run something by hand, set that variable yourself.

| | URL |
|---|---|
| Grafana: dashboards, logs (Explore → Loki), traces (Explore → Tempo) | http://127.0.0.1:3001 |
| Prometheus: raw metrics and alert state | http://127.0.0.1:9090/alerts |
| Alertmanager | http://127.0.0.1:9093 |
| Alert emails (Mailpit) | http://127.0.0.1:8025 |

Dashboards (folder **Rootnest**): *Overview* (start here), *Runtime*, *Database*, *Workers and queues*, *Product*.
They are files in `observability/grafana/dashboards/`; edit in Grafana, then export the JSON over the file.

Notes:

- `compose.yaml` starts PostgreSQL with `pg_stat_statements` and slow-statement logging. After the first restart
  with these settings, run `npm run db:setup` once so the extension and the `rootnest_monitor` login exist.
- The app is checked at `http://host.docker.internal:3000`. Running it on another port? Start the stack with
  `ROOTNEST_APP_URL=http://host.docker.internal:3002 npm run obs:up`.
- `npm run obs:test-rules` runs the alert rule tests (`observability/alerts/rootnest.rules.test.yaml`).
- `npm run obs:down` stops the stack; its data stays in Docker volumes (15 days of metrics, 7 of logs, 3 of traces).

## Production: Grafana Cloud

1. **Stack.** Create a Grafana Cloud stack in the EU region nearest the app. Free covers 10k metric series and
   50 GB each of logs and traces, kept 14 days, with 3 users.
2. **Token.** Create an access policy with only `metrics:write`, `logs:write` and `traces:write`, and a token for it.
   Store it in the secrets manager; it is given to the collector only, never to the app.
3. **Collector.** Run `otel/opentelemetry-collector-contrib` (same version as `compose.yaml`) next to the app, for
   example as an ECS sidecar, with `observability/collector/collector.grafana-cloud.yaml` and the environment
   variables listed at its top. Point the app and workers at it with `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`.
   Route container stdout to it with FireLens (Fluent Bit `forward` output to port 8006).
4. **Database login.** On the database, create the `rootnest_monitor` login as `scripts/setup-local.ts` does
   (`GRANT rootnest_monitoring, pg_monitor`), with a long random password, and enable `pg_stat_statements` in the
   parameter group. The migration owner needs `pg_read_all_stats` for `monitoring.statements()`.
5. **Alert rules.** Sync the same file Prometheus uses locally:
   `mimirtool rules sync --address=<prometheus url> --id=<instance id> --key=<token with rules:write> observability/alerts/rootnest.rules.yaml`.
6. **Contact points.** Email for `warn`, email plus the Grafana IRM / OnCall app (phone push) for `page`. Route
   `Watchdog` to a Healthchecks.io webhook that expects a ping every minute and alerts you when it stops.
7. **Synthetic Monitoring** (included in Free): HTTP checks every minute from 3 locations on
   `/api/health/ready` and the home page (alert when 2 locations fail for 2 minutes: *SiteUnreachableFromOutside*),
   a multi-step check every 5 minutes that opens Explore, a published lesson and its PDF (*KeyPagesBroken*), and the
   TLS certificate expiry check (warn at 14 days, page at 3: *TlsCertExpiring*).
8. **Dashboards.** Import the five JSON files. The *Product* and *Database* SQL panels need a PostgreSQL data
   source using `rootnest_monitor`, reached through Grafana's Private Data source Connect, so the database never
   opens to the internet.
9. **Infrastructure alarms** stay in the cloud provider (CloudWatch): RDS CPU, connections and free storage,
   load-balancer 5xx and healthy hosts, ECS running tasks, and AWS Budgets.

Cost: Free while within the limits above. The usual first limit is metric series; check *Usage* in Grafana Cloud
monthly. The collector already drops index-level database statistics and samples traces to fit.

## Adding instrumentation

- A log line: add the event to `logEvents` in `names.ts` with a fixed message, then `log.info("x.y", {small: "fields"})`
  or `log.error("x.y", error)`. Never put user input in fields.
- A metric: add the name to `metricNames`, then `counter(...)`, `histogram(...)` or `gauge(...)`. Labels must be
  small closed sets (route template, kind, outcome). Ids, slugs and free text are dropped by the wrapper.
- A product event: add it with its allowed dimensions to `productEvents` in `src/server/analytics/events.ts`,
  then `track(pool, "event", {headers, actor, dims})`. Values outside the catalogue are dropped and counted.

## Runbooks

Each alert links here. `page` means act now; `warn` means look today. Start with the *Overview* dashboard, then
the logs for the named `event` (Grafana → Explore → Loki: `{service_name="rootnest-web"} | event="..."`).

### WebErrorRateHigh

More than 2% of requests return 5xx. Check *Overview → Responses by status* and *Slowest routes* for the route,
then the `http.unhandled_error` and `api.operation_failed` logs (each has a trace link). A fresh deploy? Roll back.
Database or storage errors? See ReadinessFailing.

### WebErrorRateElevated

A smaller, longer error rate. Same steps as WebErrorRateHigh, without the urgency.

### UnhandledErrorsSpike

Rendering or API code threw unexpectedly. Group the logs by `route` and `error_name`; the stack frames are in
`error_stack`. Families see "This page couldn't load" with a reference: that is the `digest` field in the log.

### PagesSlow

Pages (not renders or downloads) are slow. Check *Database → Transaction time p95* and *Connection wait*, then the
slowest route's traces in Tempo. A cache miss storm after a deploy settles within minutes.

### RendersSlow

PDF or page-image renders are slow or turned away (`rootnest.render.limited`). Check CPU on *Runtime*, and whether
many first-time renders follow a content import. Renders are cached in storage after the first one.

### ReadinessFailing

`/api/health/ready` fails: the database or storage is unreachable from the app. The `health.ready_failed` log names
the component. Check the database's status and connection count, the bucket's permissions, and network changes.

### RootnestDown

The web app stopped sending metrics. Check the hosting service (tasks running? crash-looping?), then the collector
(TelemetryPipelineFailing). If the site loads fine, telemetry is the problem, not the app.

### CrashLoop

A service restarted more than 3 times in 15 minutes. Read its last `process.uncaught_exception` or `config.invalid`
log before the restarts; a bad environment variable is the usual cause.

### EventLoopBlocked

Something synchronous and slow is running (a big JSON, a regex, PDF work on the main thread). Find the slow spans
at the same time in Tempo.

### MemoryHigh

Memory near the task's limit. Watch whether it keeps rising (a leak: restart, then investigate heap growth) or
follows traffic (raise the task size). Change the alert's threshold with the task size.

### HostCpuHigh

The web process is CPU-bound. Usually rendering; see RendersSlow. Scale out if it follows traffic.

### DbPoolSaturated

Every pooled connection is in use and requests queue. Look for slow transactions (*Database → Transaction time by
area*) and long-running statements. Raising the pool size only helps if PostgreSQL has headroom.

### DbPoolWaitSlow

Transactions wait over 500 ms for a connection: families feel this directly. Same causes as DbPoolSaturated.

### DbConnectionsHigh

PostgreSQL is near `max_connections`. Count connections per service (pools × instances) and check for leaks
(`rootnest_db_sessions_idle_in_transaction`).

### DbSlowQueries

Statements or transactions over 500 ms. *Database → Top statements by total time* names the statement (values are
shown as `$1`). Check `EXPLAIN` and indexes, and *Sequential scans* for the table.

### DbLocksOrLongTransactions

Sessions wait on locks, or a transaction has been open over 5 minutes. A migration or a manual session is the usual
cause. Find it in `pg_stat_activity` and end it if safe.

### DbDeadlocks

Two transactions locked rows in opposite orders. The PostgreSQL log names the tables; make both code paths lock in
the same order.

### DbCpuHigh

The database is CPU-bound. Usually one expensive statement: see DbSlowQueries.

### AiWorkerDown

The AI worker has stopped while the pilot is on. Restart it (`npm run ai:worker -- --watch`); read its
`worker.loop_failed` or `ai.config_problem` logs. Queued requests resume where they stopped.

### AiQueueStuck

A request waited over 15 minutes, or a running request's lock expired. Check the worker is up and the provider's
status; expired locks are reclaimed automatically on the next loop.

### AiFailureRateHigh

Most AI requests failed or were blocked. The `ai.request_failed` logs give the stage, model and provider status.
Provider outage or a changed model id are the usual causes.

### AiUncertainSpend

A provider call ended without a confirmed cost. Compare the provider's usage dashboard with `/admin/ai` and record
the real cost.

### AiBudgetNearlyUsed

Spend is near the monthly budget (`AI_PILOT_MONTHLY_BUDGET_USD`). Raise the budget deliberately or let requests
stop at the cap; nothing is charged beyond it.

### EmailWorkerDown

The email worker stopped: sign-up, verification and reset emails wait. Restart `npm run auth:worker`; pending
emails go out on its first loop.

### EmailOutboxStuck

An email has waited over 10 minutes. Either the worker is down (EmailWorkerDown) or the SMTP server refuses it:
see `email.delivery_delayed` logs and the provider's status.

### EmailDeliveryFailing

Emails failed permanently or retry often. Check SMTP credentials, sending limits and bounces at the provider.

### ScheduledJobMissed

`storage:cleanup` (hourly) or `auth:prune` (daily) has not succeeded on time. Check the scheduler and the job's
`job.failed` log.

### StorageErrors

Object storage operations fail. Check the bucket, credentials or role, and the provider's status. Downloads and
uploads fail while this lasts.

### MediaCleanupBacklog

Deleted media waits to be removed. Run `npm run storage:cleanup` and read its output; objects with many attempts
usually have a permissions problem.

### SignInFailureSpike

Many failed sign-ins or rate-limited requests: likely password guessing. Rate limits already slow it down. If it
continues, block the source at the load balancer or WAF.

### VoiceProviderFailing

Read-aloud audio fails at the provider. See `voice.provider_failed` logs (status code) and the provider's status.

### TelemetryPipelineFailing

The collector is dropping data, so dashboards and alerts may be blind. Check the collector's logs: an expired
Grafana Cloud token, or a free-tier limit (series, ingestion rate).

### Watchdog

Always firing on purpose. If Healthchecks.io says it stopped arriving, alerting itself is broken: check the
collector, Grafana Cloud's alerting status and the contact point.

## Fire drills (local)

Run these after changing alerts, with the stack and app running:

- Stop the email worker tab: *EmailWorkerDown* email in Mailpit within about 5 minutes.
- `docker compose stop storage`: *ReadinessFailing* within 2 minutes. Start it again afterwards.
- Stop the server tab: *RootnestDown* within about 4 minutes.
