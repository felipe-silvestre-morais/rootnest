import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {deleteChild,updateChild} from '@/server/plans/service';
import {ContentError} from '@/features/authoring/document';
type Context={params:Promise<{id:string}>};
const headers={'Cache-Control':'no-store'};
export async function PUT(request:Request,{params}:Context){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!(await consumeLimit(getPool(),`children:${parent.id}`,30,3600)).allowed)throw new ContentError('Please try again in a little while.',429);
  return Response.json(await updateChild(getPool(),parent.id,validId((await params).id),body),{headers});
}catch(error){return apiError(error);}}
// Also deletes the child's plans and every entry in them.
export async function DELETE(request:Request,{params}:Context){try{const parent=await memberRequest(request,true);return Response.json(await deleteChild(getPool(),parent.id,validId((await params).id)),{headers});}catch(error){return apiError(error);}}
