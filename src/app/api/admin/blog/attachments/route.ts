import {apiError,reviewerRequest} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {blogAttachmentOptions} from '@/server/blog/service';
// Public lessons and paths matching ?q=, to add to a post as cards.
export async function GET(request:Request){try{
  const actor=await reviewerRequest(request);
  return Response.json(await blogAttachmentOptions(getPool(),actor.id,new URL(request.url).searchParams.get('q')??''),{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
