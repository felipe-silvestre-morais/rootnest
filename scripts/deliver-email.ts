import { readAuthConfig } from "../src/config/auth";
import { createPool } from "../src/server/db/connection";
import { deliverOutbox } from "../src/server/auth/outbox";
import { counter, gauge, log } from "../src/server/observability";
const pool=createPool(process.env,8,"email-worker"),config=readAuthConfig(process.env);
const failures=counter("entrello.worker.loop.failures","{failure}","Worker loop or job failures.");
// The heartbeat: EmailWorkerDown fires when this stops moving (sign-up and reset emails depend on the worker).
let lastRun=Date.now()/1000;
gauge("entrello.worker.loop.last_run","s",()=>[[lastRun,{worker:"email"}]],"When the worker last finished a polling loop (Unix seconds).");
let stopping=false;
process.on("SIGINT",()=>{stopping=true;});process.on("SIGTERM",()=>{stopping=true;});
log.info("worker.started",{worker:"email",watch:process.argv.includes("--watch")});
try {
  do {
    try { await deliverOutbox(pool,config); lastRun=Date.now()/1000; }
    catch(error) {
      // Keep polling through a database blip; the outbox keeps every message until it is sent or expires.
      failures.add(1,{worker:"email"});
      log.error("worker.loop_failed",error,{worker:"email"});
      if(!process.argv.includes("--watch")) throw error;
    }
    if(!process.argv.includes("--watch")) break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  } while(!stopping);
} finally {log.info("worker.stopped",{worker:"email",reason:stopping?"signal":"done"});await pool.end();}
