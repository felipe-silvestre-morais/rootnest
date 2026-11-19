import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {cancelSubscription,currentSubscription,subscribe} from '@/server/subscriptions/service';
import {track} from '@/server/analytics/track';
import {ContentError} from '@/features/authoring/document';
import type {BillingInterval} from '@/config/plans';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{const parent=await memberRequest(request);return Response.json(await currentSubscription(getPool(),parent.id),{headers});}catch(error){return apiError(error);}}
// {action:'subscribe',interval} always succeeds while payment is mocked; {action:'cancel'} ends Premium straight away.
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request),pool=getPool();
  if(!(await consumeLimit(pool,`subscription:${parent.id}`,20,3600)).allowed)throw new ContentError("You've changed your plan a lot just now. Please try again in a little while.",429);
  if(body.action==='subscribe'){
    if(body.interval!=='month'&&body.interval!=='year')throw new ContentError('Choose monthly or yearly.');
    const result=await subscribe(pool,parent.id,body.interval as BillingInterval);track(pool,'subscribe',{headers:request.headers,actor:parent.id,dims:{interval:body.interval}});
    return Response.json(result,{status:201,headers});
  }
  if(body.action==='cancel'){const result=await cancelSubscription(pool,parent.id);if(result.canceled)track(pool,'cancel',{headers:request.headers,actor:parent.id});return Response.json(result,{headers});}
  throw new ContentError('Choose what to do with your plan.');
}catch(error){return apiError(error);}}
