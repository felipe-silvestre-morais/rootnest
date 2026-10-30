import {adminRequest,memberRequest,documentBody,apiError,validId} from '@/server/authoring/http';
import {getAdminPath,savePath,copyPathRevision,decidePath} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){try{const actor=await memberRequest(request);return Response.json(await getAdminPath(getPool(),actor.id,validId((await params).id)),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function PUT(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),body=await documentBody(request);return Response.json(await savePath(getPool(),actor.id,validId((await params).id),body.document,body.editVersion));}catch(error){return apiError(error);}}
export async function POST(request:Request,{params}:Context){try{const actor=await memberRequest(request,true),body=await documentBody(request),id=validId((await params).id);if(body.action==='copy')return Response.json(await copyPathRevision(getPool(),actor.id,id),{status:201});await decidePath(getPool(),actor.id,id,body);return Response.json({updated:true});}catch(error){return apiError(error);}}
