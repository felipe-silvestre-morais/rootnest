import {clearExploreCache} from '@/server/catalogue/explore-cache';
import {adminRequest,memberRequest,documentBody,apiError,validId} from '@/server/authoring/http';
import {getAdminPath,savePath,duplicatePath,decidePath,publishPath,stopWaitingPath} from '@/server/paths/service';
import {deletePath} from '@/server/paths/delete';
import {getObjectStore} from '@/server/media/store';
import {getPool} from '@/server/db/client';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){try{const actor=await memberRequest(request);return Response.json(await getAdminPath(getPool(),actor.id,validId((await params).id)),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function PUT(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),body=await documentBody(request);const saved=await savePath(getPool(),actor.id,validId((await params).id),body.document,body.editVersion,body.planned);clearExploreCache();return Response.json(saved);}catch(error){return apiError(error);}}
export async function POST(request:Request,{params}:Context){try{const actor=await memberRequest(request,true),body=await documentBody(request),id=validId((await params).id);if(body.action==='duplicate')return Response.json(await duplicatePath(getPool(),actor.id,id),{status:201});
  if(body.action==='publish')return Response.json(await publishPath(getPool(),actor.id,id));
  if(body.action==='stop-waiting'){await stopWaitingPath(getPool(),actor.id,id);return Response.json({updated:true});}await decidePath(getPool(),actor.id,id,body);return Response.json({updated:true});}catch(error){return apiError(error);}}
// DELETE removes a Entrello path, and with {lessons:true} its lessons too (read-aloud files included).
export async function DELETE(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),body=await documentBody(request),store=getObjectStore();
  const {audio,...result}=await deletePath(getPool(),actor.id,validId((await params).id),body.lessons===true);
  for(const key of audio)await store.remove(key).catch(()=>{});
  return Response.json(result);
}catch(error){return apiError(error);}}
