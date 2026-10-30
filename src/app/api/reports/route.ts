import {after} from 'next/server';
import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {reportContent} from '@/server/community/service';
import {recordFunnel} from '@/server/beta/funnel';
import {ContentError} from '@/features/authoring/document';
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!(await consumeLimit(getPool(),`report:${parent.id}`,10,3600)).allowed)throw new ContentError("You've sent several reports just now. Please try again in a little while.",429);
  const result=await reportContent(getPool(),parent.id,body);after(()=>recordFunnel(getPool(),'report',request.headers));
  return Response.json(result,{status:201,headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
