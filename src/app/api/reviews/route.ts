import {currentParent} from '@/server/auth/session';
import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {communityFor,removeReview,saveReview} from '@/server/community/service';
import {track} from '@/server/analytics/track';
import {resourceId,resourceKind} from '@/features/community/reviews';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{
  const query=new URL(request.url).searchParams,actor=(await currentParent(request.headers))?.id??null;
  return Response.json(await communityFor(getPool(),actor,resourceKind(query.get('kind')),resourceId(query.get('id'))),{headers});
}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!(await consumeLimit(getPool(),`review:${parent.id}`,20,3600)).allowed)throw new ContentError("You've saved a lot of ratings just now. Please try again in a little while.",429);
  const result=await saveReview(getPool(),parent.id,body);track(getPool(),'rating',{headers:request.headers,actor:parent.id,dims:{stars:Number(body.rating),with_comment:typeof body.comment==='string'&&body.comment.trim()?'yes':'no'}});
  return Response.json(result,{headers});
}catch(error){return apiError(error);}}
export async function DELETE(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  return Response.json(await removeReview(getPool(),parent.id,body.kind,body.id),{headers});
}catch(error){return apiError(error);}}
