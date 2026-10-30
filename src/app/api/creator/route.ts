import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {deleteCreator,myCreator,saveCreator} from '@/server/creators/service';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{const parent=await memberRequest(request);return Response.json(await myCreator(getPool(),parent.id),{headers});}catch(error){return apiError(error);}}
export async function PUT(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!(await consumeLimit(getPool(),`creator:${parent.id}`,20,3600)).allowed)throw new ContentError('Please try again in a little while.',429);
  return Response.json(await saveCreator(getPool(),parent.id,body),{headers});
}catch(error){return apiError(error);}}
export async function DELETE(request:Request){try{const parent=await memberRequest(request,true);return Response.json(await deleteCreator(getPool(),parent.id),{headers});}catch(error){return apiError(error);}}
