import {adminRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {createCoverRequest} from '@/server/ai/service';
type Context={params:Promise<{id:string}>};
// Queues a new AI cover for the path; it replaces the current one when it is ready.
export async function POST(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),id=validId((await params).id);return Response.json(await createCoverRequest(getPool(),actor.id,readAiConfig(),id,await documentBody(request)),{status:201});}catch(error){return apiError(error);}}
