import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
export const dynamic = "force-dynamic";
const within=<T,>(work:Promise<T>,ms:number)=>Promise.race([work,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('timeout')),ms))]);
// Readiness for an uptime monitor: database and private storage. Never returns details.
// This address is open to everyone, so one check answers all callers for five seconds: a flood of
// requests cannot be turned into a flood of database and storage calls.
let latest:{at:number;check:Promise<unknown>}|undefined;
function ready(){
  if(!latest||Date.now()-latest.at>5000) latest={at:Date.now(),check:Promise.all([within(getPool().query("SELECT 1"),2000),within(getObjectStore().check(),3000)])};
  return latest.check;
}
export async function GET() {
  try { await ready(); return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } }); }
  catch { console.error("Readiness check failed: database or storage unavailable."); return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
