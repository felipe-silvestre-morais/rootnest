import {apiError,documentBody,reviewerRequest,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {setPostPublished} from '@/server/blog/service';
// {publish:true} shows the post to everyone; {publish:false} takes it back to a draft.
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=await reviewerRequest(request,true),id=validId((await params).id),{publish}=await documentBody(request);
  return Response.json(await setPostPublished(getPool(),actor.id,id,publish===true),{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
