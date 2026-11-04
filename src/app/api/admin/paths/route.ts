import {adminRequest,memberRequest,documentBody,apiError} from '@/server/authoring/http';
import {createPath,searchWorkshop,workshopQuery} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
export async function GET(request:Request){try{const actor=await memberRequest(request),query=workshopQuery(Object.fromEntries(new URL(request.url).searchParams));return Response.json(await searchWorkshop(getPool(),actor.id,query),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function POST(request:Request){try{const actor=await adminRequest(request,true);const {planned,...doc}=await documentBody(request);return Response.json(await createPath(getPool(),actor.id,doc,planned),{status:201});}catch(error){return apiError(error);}}
