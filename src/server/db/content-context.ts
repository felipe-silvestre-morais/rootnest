import type { Pool, PoolClient } from "pg";
import { log } from "../observability/log";
import { histogram, secondsBuckets } from "../observability/metrics";

const waitTime = histogram("rootnest.db.pool.wait_time", "s", secondsBuckets, "Time spent waiting for a pooled database connection.");
const transactionTime = histogram("rootnest.db.transaction.duration", "s", secondsBuckets, "Duration of each row-level-security transaction.");
const SLOW_MS = 500;

// Call only with a server-verified actor (or null for public reads), never a form owner ID.
// `area` is a fixed label for metrics and slow-transaction logs (for example "catalogue"); never data.
export async function withContentActor<T>(pool: Pool, actor: string | null, run: (client: PoolClient) => Promise<T>, area = "content"): Promise<T> {
  const waited = performance.now();
  const client = await pool.connect();
  const started = performance.now();
  waitTime.record((started - waited) / 1000, { area });
  let outcome = "ok";
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE rootnest_content");
    await client.query("SELECT set_config('rootnest.user_id',$1,true)",[actor ?? ""]);
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) { outcome = "error"; await client.query("ROLLBACK"); throw error; }
  finally {
    client.release();
    const ms = performance.now() - started;
    transactionTime.record(ms / 1000, { area, outcome });
    if (ms > SLOW_MS) log.warn("db.slow_transaction", { area, duration_ms: Math.round(ms), outcome });
  }
}
