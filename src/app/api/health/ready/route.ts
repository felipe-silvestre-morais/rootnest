import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {counter,histogram,log} from '@/server/observability';

const checks=counter('entrello.health.checks','{check}','Readiness checks by component and outcome.');
const checkTime=histogram('entrello.health.check.duration','s',undefined,'How long each readiness check took.');
export const dynamic = "force-dynamic";
const within=<T,>(work:Promise<T>,ms:number)=>Promise.race([work,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('timeout')),ms))]);
// Each component is timed and counted separately, so a failure says whether the database or storage is down.
async function component(name:'db'|'storage',work:()=>Promise<unknown>,ms:number){
  const started=performance.now();
  try{await within(work(),ms);checks.add(1,{component:name,outcome:'ok'});}
  catch(error){checks.add(1,{component:name,outcome:'error'});log.error('health.ready_failed',error,{component:name});throw error;}
  finally{checkTime.record((performance.now()-started)/1000,{component:name});}
}
// Readiness for an uptime monitor: database and private storage. Never returns details.
// This address is open to everyone, so one check answers all callers for five seconds: a flood of
// requests cannot be turned into a flood of database and storage calls.
let latest:{at:number;check:Promise<unknown>}|undefined;
function ready(){
  if(!latest||Date.now()-latest.at>5000) latest={at:Date.now(),check:Promise.all([component('db',()=>getPool().query("SELECT 1"),2000),component('storage',()=>getObjectStore().check(),3000)])};
  return latest.check;
}
export async function GET() {
  try { await ready(); return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
