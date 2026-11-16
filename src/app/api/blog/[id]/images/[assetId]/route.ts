import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {blogImageKey} from '@/server/blog/service';
// A picture from a blog post, for anyone who may read the post. Cards use the small preview (?size=card).
// The address carries the picture's own id, so a changed picture is a new address and this one can be cached.
export async function GET(request:Request,{params}:{params:Promise<{id:string;assetId:string}>}){try{
  const {id,assetId}=await params,actor=(await currentParent(request.headers))?.id??null;
  const variant=new URL(request.url).searchParams.get('size')==='card'?'preview':'original';
  const bytes=await getObjectStore().get(await blogImageKey(getPool(),actor,validId(id),validId(assetId),variant));
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/webp','Content-Length':String(bytes.length),'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}catch(error){return apiError(error);}}
