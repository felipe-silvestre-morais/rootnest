import {adminRequest,documentBody,apiError} from '@/server/authoring/http';
import {createPath,adminPaths} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
export async function GET(request:Request){try{const actor=await adminRequest(request);return Response.json(await adminPaths(getPool(),actor.id),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function POST(request:Request){try{const actor=await adminRequest(request,true);return Response.json(await createPath(getPool(),actor.id,await documentBody(request)),{status:201});}catch(error){return apiError(error);}}
