import { createPool } from "../src/server/db/connection";
const pool=createPool();
try {
  await pool.query('DELETE FROM auth_session WHERE "expiresAt"<=now()');
  await pool.query('DELETE FROM auth_verification WHERE "expiresAt"<=now()');
  await pool.query('DELETE FROM auth_rate_limit WHERE "lastRequest"<$1',[Date.now()-86400000]);
  await pool.query("DELETE FROM auth_email_outbox WHERE expires_at<now()-interval '1 day' OR (status='sent' AND sent_at<now()-interval '1 day')");
  console.log("Expired account security records pruned. No private details were logged.");
} finally {await pool.end();}
