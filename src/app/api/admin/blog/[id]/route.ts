import {apiError,documentBody,reviewerRequest,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {deletePost,savePost} from '@/server/blog/service';
type Context={params:Promise<{id:string}>};
// Saves the post over the version the editor loaded ({document, editVersion}).
export async function PUT(request:Request,{params}:Context){try{
  const actor=await reviewerRequest(request,true),id=validId((await params).id),{document,editVersion}=await documentBody(request);
  return Response.json(await savePost(getPool(),actor.id,id,document,editVersion),{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
export async function DELETE(request:Request,{params}:Context){try{
  const actor=await reviewerRequest(request,true);await deletePost(getPool(),actor.id,validId((await params).id));return new Response(null,{status:204});
}catch(error){return apiError(error);}}
