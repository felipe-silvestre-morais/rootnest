import {adminRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {createGenerationRequest,pilotOverview} from '@/server/ai/service';
export async function GET(request:Request){try{const actor=await adminRequest(request);return Response.json(await pilotOverview(getPool(),actor.id,readAiConfig()),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
// Queues a request; `npm run ai:worker` performs the provider calls.
export async function POST(request:Request){try{const actor=await adminRequest(request,true);return Response.json(await createGenerationRequest(getPool(),actor.id,readAiConfig(),await documentBody(request)),{status:201});}catch(error){return apiError(error);}}
