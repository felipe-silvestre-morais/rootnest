import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {pathCoverKey} from '@/server/paths/service';
// A path's cover picture, for anyone who may read the path. The card uses the small preview; the path page the full image.
// Links carry the cover's id, so a new cover is a new address and the old one can be cached.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),variant=new URL(request.url).searchParams.get('size')==='full'?'original':'preview',actor=(await currentParent(request.headers))?.id??null;
  const bytes=await getObjectStore().get(await pathCoverKey(getPool(),actor,id,variant));
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/webp','Content-Length':String(bytes.length),'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}catch(error){return apiError(error);}}
