import {adminRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {createGenerationRequest,pilotOverview} from '@/server/ai/service';
import {track} from '@/server/analytics/track';
export async function GET(request:Request){try{const actor=await adminRequest(request);return Response.json(await pilotOverview(getPool(),actor.id,readAiConfig()),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
// Queues a request; `npm run ai:worker` performs the provider calls.
export async function POST(request:Request){try{
  const actor=await adminRequest(request,true),body=await documentBody(request),created=await createGenerationRequest(getPool(),actor.id,readAiConfig(),body);
  track(getPool(),'ai_request',{headers:request.headers,actor:actor.id,dims:{kind:body.kind==='upload'||body.kind==='path'?body.kind:'lesson'}});
  return Response.json(created,{status:201});
}catch(error){return apiError(error);}}
