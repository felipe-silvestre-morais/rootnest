import {ContentError} from '@/features/authoring/document';
import {apiError,documentBody,memberRequest,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {setHeart} from '@/server/blog/service';
// Gives or takes back a heart: {hearted: true|false}. Any signed-in account may do this on a published post.
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=await memberRequest(request,true),id=validId((await params).id),body=await documentBody(request);
  if(typeof body.hearted!=='boolean')throw new ContentError('Choose whether to give a heart.');
  const limit=await consumeLimit(getPool(),`blog-heart:${actor.id}`,60,3600);
  if(!limit.allowed)throw new ContentError('That is a lot of hearts for one hour. Please try again later.',429);
  return Response.json(await setHeart(getPool(),actor.id,id,body.hearted),{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
