import {apiError,documentBody,reviewerRequest} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {createPost} from '@/server/blog/service';
// Starts a post as a draft. Only staff see it until it is published.
export async function POST(request:Request){try{
  const actor=await reviewerRequest(request,true);
  return Response.json(await createPost(getPool(),actor.id,await documentBody(request)),{status:201});
}catch(error){return apiError(error);}}
