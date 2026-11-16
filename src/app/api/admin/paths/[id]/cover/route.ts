import {adminRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {ingestImage} from '@/server/media/service';
import {getObjectStore} from '@/server/media/store';
import {MAX_IMAGE_BYTES} from '@/server/media/image';
import {setPathCover} from '@/server/paths/service';
import {consumeLimit} from '@/server/auth/rate-limit';
import {ContentError} from '@/features/authoring/document';
type Context={params:Promise<{id:string}>};
// An admin's own picture becomes the path's cover. The body is the image itself, as for lesson pages.
export async function POST(request:Request,{params}:Context){try{
  const actor=await adminRequest(request,true),id=validId((await params).id);
  const limit=await consumeLimit(getPool(),`image-upload:${actor.id}`,20,3600);if(!limit.allowed) throw new ContentError('Too many uploads. Please try again later.',429);
  if(Number(request.headers.get('content-length')??0)>MAX_IMAGE_BYTES) throw new ContentError('Choose an image up to 8 MB.',413);
  if(!request.body) throw new ContentError('Choose an image.');
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_IMAGE_BYTES){await reader.cancel();throw new ContentError('Choose an image up to 8 MB.',413);}chunks.push(value);}}finally{reader.releaseLock();}
  const name=decodeURIComponent(request.headers.get('x-file-name')??'path-cover').slice(0,300);
  const asset=await ingestImage(getPool(),getObjectStore(),actor.id,Buffer.concat(chunks),{contentType:request.headers.get('content-type')??'',name,origin:'human',rights:'Uploaded by a Entrello admin as a learning path cover.',licence:'Entrello'});
  await setPathCover(getPool(),actor.id,id,asset.id);
  return Response.json({assetId:asset.id},{status:201});
}catch(error){return apiError(error);}}
// Removes the cover; the path shows its first lessons' pages again. The image stays in the media library.
export async function DELETE(request:Request,{params}:Context){try{const actor=await adminRequest(request,true);await setPathCover(getPool(),actor.id,validId((await params).id),null);return new Response(null,{status:204});}catch(error){return apiError(error);}}
