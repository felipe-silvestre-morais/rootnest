import {apiError,reviewerRequest} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {ingestImage} from '@/server/media/service';
import {getObjectStore} from '@/server/media/store';
import {MAX_IMAGE_BYTES} from '@/server/media/image';
import {consumeLimit} from '@/server/auth/rate-limit';
import {ContentError} from '@/features/authoring/document';
// A picture for a blog post. The body is the image itself, as for path covers; it joins the post when the post is saved.
const origins={human:'Made or photographed by Entrello',ai:'Made with an AI tool for Entrello',licensed:'Used with permission or under a free licence'} as const;
export async function POST(request:Request){try{
  const actor=await reviewerRequest(request,true);
  const limit=await consumeLimit(getPool(),`image-upload:${actor.id}`,20,3600);if(!limit.allowed) throw new ContentError('Too many uploads. Please try again later.',429);
  if(Number(request.headers.get('content-length')??0)>MAX_IMAGE_BYTES) throw new ContentError('Choose an image up to 8 MB.',413);
  if(!request.body) throw new ContentError('Choose an image.');
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_IMAGE_BYTES){await reader.cancel();throw new ContentError('Choose an image up to 8 MB.',413);}chunks.push(value);}}finally{reader.releaseLock();}
  const name=decodeURIComponent(request.headers.get('x-file-name')??'blog-picture').slice(0,300);
  const origin=request.headers.get('x-image-origin') as keyof typeof origins|null,kind=origin&&Object.hasOwn(origins,origin)?origin:'human';
  const asset=await ingestImage(getPool(),getObjectStore(),actor.id,Buffer.concat(chunks),{contentType:request.headers.get('content-type')??'',name,origin:kind,rights:`${origins[kind]}, uploaded for the Entrello blog.`,licence:'Entrello blog'});
  return Response.json(asset,{status:201});
}catch(error){return apiError(error);}}
