import {memberRequest,apiError} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {listAssets,ingestImage} from '@/server/media/service';
import {getObjectStore} from '@/server/media/store';
import {MAX_IMAGE_BYTES} from '@/server/media/image';
import {ContentError} from '@/features/authoring/document';
import {consumeLimit} from '@/server/auth/rate-limit';
export async function GET(request:Request){try{const actor=await memberRequest(request);return Response.json(await listAssets(getPool(),actor.id),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const actor=await memberRequest(request,true);
  const limit=await consumeLimit(getPool(),`image-upload:${actor.id}`,20,3600);if(!limit.allowed) throw new ContentError('Too many uploads. Please try again later.',429);
  const header=request.headers.get('x-asset-metadata');if(!header||header.length>6000) throw new ContentError('Add image source and licence details.');
  let metadata;try{metadata=JSON.parse(decodeURIComponent(header));}catch{throw new ContentError('Check the image details.');}
  if(!metadata||typeof metadata.name!=='string'||metadata.name.length>300) throw new ContentError('Choose an image with a shorter filename.');
  if(Number(request.headers.get('content-length')??0)>MAX_IMAGE_BYTES) throw new ContentError('Choose an image up to 8 MB.',413);
  if(!request.body) throw new ContentError('Choose an image.');
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_IMAGE_BYTES){await reader.cancel();throw new ContentError('Choose an image up to 8 MB.',413);}chunks.push(value);}}finally{reader.releaseLock();}
  return Response.json(await ingestImage(getPool(),getObjectStore(),actor.id,Buffer.concat(chunks),{...metadata,contentType:request.headers.get('content-type')??''}),{status:201});
}catch(error){return apiError(error);}}
