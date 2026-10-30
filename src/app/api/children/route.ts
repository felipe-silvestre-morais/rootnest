import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {createChild,listChildren,membership} from '@/server/plans/service';
import {planKind} from '@/features/plans/children';
import {childProfilesEnabled} from '@/config/site';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
// Child details travel only in request and response bodies, never in URLs or logs.
export async function GET(request:Request){try{
  const parent=await memberRequest(request),query=new URL(request.url).searchParams;
  if(query.has('kind'))return Response.json({enabled:childProfilesEnabled(),children:await membership(getPool(),parent.id,planKind(query.get('kind')),validId(query.get('id')??''))},{headers});
  return Response.json({enabled:childProfilesEnabled(),children:await listChildren(getPool(),parent.id)},{headers});
}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!childProfilesEnabled())throw new ContentError('Child profiles are not available yet.',403);
  if(!(await consumeLimit(getPool(),`children:${parent.id}`,30,3600)).allowed)throw new ContentError('Please try again in a little while.',429);
  if(body.acknowledged!==true&&!(await listChildren(getPool(),parent.id)).length)throw new ContentError('Please confirm you have read what Rootnest keeps about your child.');
  return Response.json(await createChild(getPool(),parent.id,body),{status:201,headers});
}catch(error){return apiError(error);}}
