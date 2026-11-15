import { createPool } from "../src/server/db/connection";
import { withContentActor } from "../src/server/db/content-context";
import { runJob } from "./lib/job";
const pool=createPool(process.env,8,"job");
try {
  await runJob("prune-auth",async()=>{
    await pool.query('DELETE FROM auth_session WHERE "expiresAt"<=now()');
    await pool.query('DELETE FROM auth_verification WHERE "expiresAt"<=now()');
    await pool.query('DELETE FROM auth_rate_limit WHERE "lastRequest"<$1',[Date.now()-86400000]);
    await pool.query("DELETE FROM auth_email_outbox WHERE expires_at<now()-interval '1 day' OR (status='sent' AND sent_at<now()-interval '1 day')");
    // Product analytics events are kept for 13 months (migration 0063).
    await withContentActor(pool,null,client=>client.query("SELECT prune_analytics_events()"),"prune");
    console.log("Expired account security records and old analytics events pruned. No private details were logged.");
  });
} finally {await pool.end();}
