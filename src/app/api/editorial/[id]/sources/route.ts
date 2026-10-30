import {apiError,documentBody,memberRequest,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {addSource,removeSource} from '@/server/editorial/service';
type Context={params:Promise<{id:string}>};
// Verification sources for a draft or pending revision.
export async function POST(request:Request,{params}:Context){try{const actor=await memberRequest(request,true);return Response.json(await addSource(getPool(),actor.id,validId((await params).id),await documentBody(request)),{status:201});}catch(error){return apiError(error);}}
export async function DELETE(request:Request,{params}:Context){try{
  const actor=await memberRequest(request,true),source=validId(new URL(request.url).searchParams.get('source')??'');
  await removeSource(getPool(),actor.id,validId((await params).id),source);return new Response(null,{status:204});
}catch(error){return apiError(error);}}
