import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
export const dynamic = "force-dynamic";
const within=<T,>(work:Promise<T>,ms:number)=>Promise.race([work,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('timeout')),ms))]);
// Readiness for an uptime monitor: database and private storage. Never returns details.
export async function GET() {
  try { await Promise.all([within(getPool().query("SELECT 1"),2000),within(getObjectStore().check(),3000)]); return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } }); }
  catch { console.error("Readiness check failed: database or storage unavailable."); return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
