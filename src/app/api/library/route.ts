import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getLibrary,saveResource,removeResource} from '@/server/library/service';
import {ContentError} from '@/features/authoring/document';
import {track} from '@/server/analytics/track';
export async function GET(request:Request){try{const parent=await memberRequest(request);return Response.json(await getLibrary(getPool(),parent.id),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
async function mutate(request:Request){try{const parent=await memberRequest(request,true),body=await documentBody(request);if(body.kind!=='lesson'&&body.kind!=='path')throw new ContentError('Choose a lesson or path.');
  const id=validId(body.id);if(request.method==='DELETE'){await removeResource(getPool(),parent.id,body.kind,id);track(getPool(),'unsave',{headers:request.headers,actor:parent.id,dims:{kind:body.kind}});return Response.json({saved:false},{headers:{'Cache-Control':'no-store'}});}
  const saved=await saveResource(getPool(),parent.id,body.kind,id);track(getPool(),'save',{headers:request.headers,actor:parent.id,dims:{kind:body.kind}});
  return Response.json(saved,{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
export const POST=mutate;export const DELETE=mutate;
