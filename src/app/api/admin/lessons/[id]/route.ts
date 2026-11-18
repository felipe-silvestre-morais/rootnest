import {clearExploreCache} from '@/server/catalogue/explore-cache';
import {adminRequest,documentBody,apiError,validId} from '@/server/authoring/http';
import {getLesson,saveLesson,duplicateLesson,deleteDraftLesson} from '@/server/authoring/service';
import {getObjectStore} from '@/server/media/store';
import {getPool} from '@/server/db/client';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){try{const actor=await adminRequest(request);return Response.json(await getLesson(getPool(),actor.id,validId((await params).id)),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function PUT(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),body=await documentBody(request);const saved=await saveLesson(getPool(),actor.id,validId((await params).id),body.document,body.editVersion);clearExploreCache();return Response.json(saved);}catch(error){return apiError(error);}}
// POST makes a new draft lesson from this one.
export async function POST(request:Request,{params}:Context){try{const actor=await adminRequest(request,true);return Response.json(await duplicateLesson(getPool(),actor.id,validId((await params).id)),{status:201});}catch(error){return apiError(error);}}
// DELETE removes a Entrello lesson that was never published, with its read-aloud audio files.
export async function DELETE(request:Request,{params}:Context){try{const actor=await adminRequest(request,true),store=getObjectStore();
  const result=await deleteDraftLesson(getPool(),actor.id,validId((await params).id));
  for(const key of result.audio) await store.remove(key).catch(()=>{});
  return Response.json({deleted:true});
}catch(error){return apiError(error);}}
