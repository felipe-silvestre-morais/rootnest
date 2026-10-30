import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {hideCreator} from '@/server/creators/service';
import {ContentError} from '@/features/authoring/document';
// Moderators hide a creator name with a reason the parent sees; the database checks the role.
export async function POST(request:Request,{params}:{params:Promise<{slug:string}>}){try{
  const actor=await memberRequest(request,true),body=await documentBody(request),slug=(await params).slug;
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))throw new ContentError('This creator could not be found.',404);
  return Response.json(await hideCreator(getPool(),actor.id,slug,body.reason),{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
