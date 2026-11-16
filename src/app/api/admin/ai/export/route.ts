import {adminRequest,apiError} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {exportPilotCsv} from '@/server/ai/service';
// CSV of requests or of every provider call, for offline cost and quality analysis.
export async function GET(request:Request){try{
  const actor=await adminRequest(request),kind=new URL(request.url).searchParams.get('kind')==='attempts'?'attempts':'requests';
  const body=await exportPilotCsv(getPool(),actor.id,kind),date=new Date().toISOString().slice(0,10);
  return new Response(`﻿${body}`,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="entrello-ai-${kind}-${date}.csv"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}catch(error){return apiError(error);}}
