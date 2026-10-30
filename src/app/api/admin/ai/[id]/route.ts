import {adminRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {evaluateGenerationRequest,getGenerationRequest,resumeGenerationRequest} from '@/server/ai/service';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){try{const actor=await adminRequest(request);return Response.json(await getGenerationRequest(getPool(),actor.id,validId((await params).id)),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
// Resume a failed, paused or budget-stopped request from its last checkpoint.
export async function POST(request:Request,{params}:Context){try{const actor=await adminRequest(request,true);await resumeGenerationRequest(getPool(),actor.id,validId((await params).id));return new Response(null,{status:204});}catch(error){return apiError(error);}}
// Record the admin's evaluation for the feasibility analysis.
export async function PUT(request:Request,{params}:Context){try{const actor=await adminRequest(request,true);await evaluateGenerationRequest(getPool(),actor.id,validId((await params).id),await documentBody(request));return new Response(null,{status:204});}catch(error){return apiError(error);}}
