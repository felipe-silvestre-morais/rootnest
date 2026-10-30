import {adminRequest,documentBody,apiError,validId} from '@/server/authoring/http';
import {getLesson,saveLesson,copyRevision} from '@/server/authoring/service';
import {getPool} from '@/server/db/client';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){try{const actor=await adminRequest(request);return Response.json(await getLesson(getPool(),actor.id,validId((await params).id)),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function PUT(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),body=await documentBody(request);return Response.json(await saveLesson(getPool(),actor.id,validId((await params).id),body.document,body.editVersion));}catch(error){return apiError(error);}}
export async function POST(request:Request,{params}:Context){try{const actor=await adminRequest(request,true);return Response.json(await copyRevision(getPool(),actor.id,validId((await params).id)),{status:201});}catch(error){return apiError(error);}}
