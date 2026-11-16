import { createCipheriv,createDecipheriv,createHash,randomBytes } from "node:crypto";
import type { Pool } from "pg";
import type { readAuthConfig } from "@/config/auth";
import { createMailer } from "./email";
import { log } from "../observability/log";
import { counter, histogram, slowSecondsBuckets } from "../observability/metrics";

const deliveries = counter("entrello.email.deliveries", "{email}", "Account emails by outcome: sent, retry, failed (gave up), expired.");
const sendTime = histogram("entrello.email.send.duration", "s", slowSecondsBuckets, "Time to hand one email to SMTP.");

type Config=ReturnType<typeof readAuthConfig>;
type Mail={to:string;subject:string;text:string};
function key(secret:string){return createHash("sha256").update(`entrello-email-outbox:${secret}`).digest();}
function encrypt(mail:Mail,secret:string){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(secret),iv);
  const payload=Buffer.concat([cipher.update(JSON.stringify(mail),"utf8"),cipher.final()]);
  return [iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),payload.toString("base64url")].join(".");
}
function decrypt(payload:string,secret:string):Mail{
  const [iv,tag,body]=payload.split(".");
  const cipher=createDecipheriv("aes-256-gcm",key(secret),Buffer.from(iv,"base64url"));
  cipher.setAuthTag(Buffer.from(tag,"base64url"));
  return JSON.parse(Buffer.concat([cipher.update(Buffer.from(body,"base64url")),cipher.final()]).toString("utf8"));
}
export async function enqueueEmail(pool:Pool,config:Config,mail:Mail,expiresIn:number,userId:string){
  await pool.query("INSERT INTO auth_email_outbox(user_id,payload,expires_at) VALUES($1,$2,now()+$3*interval '1 second')",[userId,encrypt(mail,config.secret),expiresIn]);
}
export async function deliverOutbox(pool:Pool,config:Config,maxMessages=20){
  const mailer=createMailer(config);
  let delivered=0;
  for(let attempt=0;attempt<maxMessages;attempt++){
    const client=await pool.connect();
    let row:{id:string;user_id:string;payload:string;attempts:number;expires_at:Date;created_at:Date}|undefined;
    try {
      await client.query("BEGIN");
      const result=await client.query(`SELECT id,user_id,payload,attempts,expires_at,created_at FROM auth_email_outbox
        WHERE (status='pending' AND available_at<=now()) OR (status='sending' AND locked_at<now()-interval '5 minutes')
        ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`);
      row=result.rows[0];
      if(row) await client.query("UPDATE auth_email_outbox SET status='sending',locked_at=now(),attempts=attempts+1 WHERE id=$1",[row.id]);
      await client.query("COMMIT");
    } catch(error){await client.query("ROLLBACK");throw error;} finally{client.release();}
    if(!row) break;
    if(!(await pool.query("SELECT id FROM auth_user WHERE id=$1",[row.user_id])).rowCount) {
      if(row.created_at.getTime()<Date.now()-300000) await pool.query("UPDATE auth_email_outbox SET status='expired',payload='',locked_at=null WHERE id=$1",[row.id]);
      else await pool.query("UPDATE auth_email_outbox SET status='pending',available_at=now()+interval '1 second',locked_at=null WHERE id=$1",[row.id]);
      continue;
    }
    if(row.expires_at.getTime()<=Date.now()) {await pool.query("UPDATE auth_email_outbox SET status='expired',payload='',locked_at=null WHERE id=$1",[row.id]);deliveries.add(1,{outcome:"expired"});continue;}
    const started=performance.now();
    try {
      const mail=decrypt(row.payload,config.secret);
      await mailer.send(mail.to,mail.subject,mail.text);
      await pool.query("UPDATE auth_email_outbox SET status='sent',payload='',sent_at=now(),locked_at=null,error_class=null WHERE id=$1",[row.id]);
      sendTime.record((performance.now()-started)/1000,{outcome:"ok"});deliveries.add(1,{outcome:"sent"});
      delivered++;
    } catch(error) {
      sendTime.record((performance.now()-started)/1000,{outcome:"error"});
      const finalAttempt=row.attempts+1>=6;
      deliveries.add(1,{outcome:finalAttempt?"failed":"retry"});
      await pool.query("UPDATE auth_email_outbox SET status=CASE WHEN attempts>=6 THEN 'failed' ELSE 'pending' END,available_at=now()+least(3600,30*power(2,attempts))*interval '1 second',locked_at=null,error_class='delivery_failed' WHERE id=$1",[row.id]);
      if(finalAttempt) log.error("email.delivery_failed",error,{attempts:row.attempts+1,email_row:row.id});
      else log.warn("email.delivery_delayed",{attempts:row.attempts+1,email_row:row.id,error_class:"delivery_failed"});
    }
  }
  return delivered;
}
