import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { counter } from "../observability/metrics";

const hits = counter("rootnest.rate_limit.hits", "{request}", "Requests stopped by a rate limit, by bucket (never the identifier).");

export async function consumeLimit(pool: Pool, identifier: string, max: number, windowSeconds: number) {
  const key = createHash("sha256").update(identifier).digest("hex");
  const now = Date.now();
  const threshold = now - windowSeconds*1000;
  const result = await pool.query(`INSERT INTO auth_rate_limit(id,key,count,"lastRequest") VALUES($1,$2,1,$3)
    ON CONFLICT(key) DO UPDATE SET
    count=CASE WHEN auth_rate_limit."lastRequest"<=$4 THEN 1 ELSE auth_rate_limit.count+1 END,
    "lastRequest"=CASE WHEN auth_rate_limit."lastRequest"<=$4 THEN $3 ELSE auth_rate_limit."lastRequest" END
    RETURNING count,"lastRequest"`,[randomUUID(),key,now,threshold]);
  const row=result.rows[0];
  // The bucket is the fixed prefix before the first colon (email, plan, image-upload…), never the identifier.
  if (row.count > max) hits.add(1, { bucket: identifier.split(":")[0] });
  return { allowed:row.count<=max, retryAfter:row.count<=max ? null : Math.max(1,Math.ceil((Number(row.lastRequest)+windowSeconds*1000-now)/1000)) };
}
