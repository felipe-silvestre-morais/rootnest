import type { Pool } from "pg";
import { readObservabilityConfig, type AnalyticsSinkName } from "@/config/observability";
import { countFunnel, countsVisit, funnelEvents, type FunnelEvent } from "../beta/funnel";
import { withContentActor } from "../db/content-context";
import { actorRef } from "../observability/context";
import { log } from "../observability/log";
import { counter } from "../observability/metrics";
import { cleanDims, type DimsOf, type ProductEvent } from "./events";

// Product analytics, first-party. Every event goes to the sinks named in ANALYTICS_SINKS (default postgres,otel):
//   postgres → analytics_event rows (migration 0063), read by staff dashboards in Grafana and /admin/beta
//   otel     → the entrello.product.events counter, next to system health in Grafana
//   console  → development only
// A signed-in parent is recorded as a pseudonymous reference (an HMAC of the account id), so behaviour over
// time can be studied without storing who it is. Visitors who aren't signed in are counted with no reference.
// Browsers that send Global Privacy Control or Do Not Track are never recorded. Recording never blocks or
// breaks the request that triggered it.
type HeaderSource = { get(name: string): string | null };
export type TrackOptions<E extends ProductEvent> = { headers?: HeaderSource | null; actor?: string | null; dims?: DimsOf<E> };
export interface AnalyticsSink {
  name: AnalyticsSinkName;
  write(pool: Pool, rows: AnalyticsRow[]): Promise<void>;
}
export type AnalyticsRow = { at: string; event: ProductEvent; actor_ref: string | null; dims: Record<string, string> };

const events = counter("entrello.product.events", "{event}", "Product analytics events (no visitor details).");
const rejected = counter("entrello.analytics.rejected", "{dimension}", "Analytics dimensions dropped because they are not in the catalogue.");

const postgresSink: AnalyticsSink = {
  name: "postgres",
  async write(pool, rows) {
    await withContentActor(pool, null, client => client.query("SELECT record_analytics_events($1::jsonb)", [JSON.stringify(rows)]));
  }
};
const consoleSink: AnalyticsSink = {
  name: "console",
  async write(_pool, rows) { for (const row of rows) log.info("analytics.event", { analytics_event: row.event, dims: JSON.stringify(row.dims) }); }
};

let sinks: Set<AnalyticsSinkName> | undefined;
function enabled(name: AnalyticsSinkName) { return (sinks ??= new Set(readObservabilityConfig().analyticsSinks)).has(name); }

const FLUSH_MS = 5000, MAX_PENDING = 2000;
const pending = new Map<Pool, AnalyticsRow[]>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function track<E extends ProductEvent>(pool: Pool, event: E, options: TrackOptions<E> = {}) {
  try {
    if (!countsVisit(options.headers)) return;
    const { clean, dropped } = cleanDims(event, options.dims as Record<string, unknown> | undefined);
    if (dropped) rejected.add(dropped, { event });
    // The anonymous daily totals on /admin/beta keep working exactly as before.
    if (event in funnelEvents) countFunnel(pool, event as FunnelEvent, options.headers);
    if (enabled("otel")) events.add(1, { event, ...clean });
    if (!enabled("postgres") && !enabled("console")) return;
    const rows = pending.get(pool) ?? [];
    pending.set(pool, rows);
    if (rows.length >= MAX_PENDING) return;
    rows.push({ at: new Date().toISOString(), event, actor_ref: options.actor ? actorRef(options.actor, "analytics") : null, dims: clean });
    if (!timer) { timer = setTimeout(() => { void flushAnalytics(); }, FLUSH_MS); timer.unref?.(); }
  } catch { /* analytics never breaks a request */ }
}

/** Writes everything pending now. Called on a timer, and before a worker or server stops. */
export async function flushAnalytics() {
  if (timer) { clearTimeout(timer); timer = undefined; }
  const batches = [...pending];
  pending.clear();
  await Promise.all(batches.map(async ([pool, rows]) => {
    if (!rows.length) return;
    for (const sink of [postgresSink, consoleSink]) {
      if (!enabled(sink.name)) continue;
      try { await sink.write(pool, rows); }
      catch (error) { log.warn("analytics.flush_failed", { sink: sink.name, events: rows.length, ...errorCode(error) }); }
    }
  }));
}
function errorCode(error: unknown) { return typeof error === "object" && error && "code" in error ? { pg_code: String((error as { code: unknown }).code) } : {}; }

// One active_day event per signed-in parent per day and process (dashboards count distinct references).
const seen = new Set<string>();
let seenDay = "";
export function trackActiveDay(pool: Pool, userId: string, headers: HeaderSource) {
  const day = new Date().toISOString().slice(0, 10);
  if (day !== seenDay) { seen.clear(); seenDay = day; }
  if (seen.has(userId)) return;
  if (seen.size > 50_000) seen.clear();
  seen.add(userId);
  track(pool, "active_day", { headers, actor: userId });
}

/** For tests: forget the sink choice so a changed ANALYTICS_SINKS is read again. */
export function resetAnalyticsForTests() { sinks = undefined; pending.clear(); seen.clear(); }
