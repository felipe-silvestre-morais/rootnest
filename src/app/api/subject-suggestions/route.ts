import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {mySuggestions,suggestSubject} from '@/server/subjects/service';
import {ContentError} from '@/features/authoring/document';
import {track} from '@/server/analytics/track';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{const parent=await memberRequest(request);return Response.json(await mySuggestions(getPool(),parent.id),{headers});}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!(await consumeLimit(getPool(),`subject-suggestion:${parent.id}`,10,3600)).allowed)throw new ContentError('Thank you for all your ideas! Please try again in a little while.',429);
  const suggestion=await suggestSubject(getPool(),parent.id,body);
  track(getPool(),'subject_suggest',{headers:request.headers,actor:parent.id});
  return Response.json(suggestion,{status:201,headers});
}catch(error){return apiError(error);}}
