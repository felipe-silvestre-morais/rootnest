import type { Pool } from "pg";
import { log } from "../observability/log";
import { gauge } from "../observability/metrics";

// Connection pool gauges (OpenTelemetry database client conventions), one series per named pool.
// A pool that keeps requests waiting is the first sign the database or the pool size is the bottleneck.
const pools = new Map<string, { pool: Pool; max: number; waitingSince?: number; warnedAt?: number }>();

export function trackPool(pool: Pool, name: string, max: number) {
  // Several pools can share a name (tests, scripts); the latest one is the one reported.
  pools.set(name, { pool, max });
}

const all = () => [...pools.entries()];
gauge("entrello.db.pool.connections", "{connection}", () => all().flatMap(([name, { pool }]) => [
  [pool.totalCount - pool.idleCount, { pool: name, state: "used" }],
  [pool.idleCount, { pool: name, state: "idle" }]
] as Array<[number, Record<string, string>]>), "Open connections by state.");
gauge("entrello.db.pool.max", "{connection}", () => all().map(([name, { max }]) => [max, { pool: name }] as [number, Record<string, string>]), "Largest number of connections the pool may open.");
gauge("entrello.db.pool.pending", "{request}", () => all().map(([name, entry]) => {
  const waiting = entry.pool.waitingCount;
  // Log (at most once a minute per pool) when requests have been waiting for over two seconds.
  const now = Date.now();
  if (!waiting) entry.waitingSince = undefined;
  else {
    entry.waitingSince ??= now;
    if (now - entry.waitingSince > 2000 && (!entry.warnedAt || now - entry.warnedAt > 60_000)) {
      entry.warnedAt = now;
      log.warn("db.pool_saturated", { pool: name, waiting, max: entry.max });
    }
  }
  return [waiting, { pool: name }] as [number, Record<string, string>];
}), "Requests waiting for a free connection.");
