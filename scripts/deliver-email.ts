import { readAuthConfig } from "../src/config/auth";
import { createPool } from "../src/server/db/connection";
import { deliverOutbox } from "../src/server/auth/outbox";
const pool=createPool(),config=readAuthConfig(process.env);
let stopping=false;
process.on("SIGINT",()=>{stopping=true;});process.on("SIGTERM",()=>{stopping=true;});
try {
  do {
    await deliverOutbox(pool,config);
    if(!process.argv.includes("--watch")) break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  } while(!stopping);
} finally {await pool.end();}
