import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {createContribution,myLessons} from '@/server/contributions/service';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{const parent=await memberRequest(request);return Response.json(await myLessons(getPool(),parent.id),{headers});}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true);
  if(!(await consumeLimit(getPool(),`my-lesson:${parent.id}`,60,3600)).allowed)throw new ContentError("You've saved a lot just now. Please try again in a little while.",429);
  return Response.json(await createContribution(getPool(),parent.id,await documentBody(request)),{status:201,headers});
}catch(error){return apiError(error);}}
