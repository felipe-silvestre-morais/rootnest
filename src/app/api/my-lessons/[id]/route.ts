import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {duplicateLesson,getLesson,saveLesson} from '@/server/authoring/service';
import {deleteContribution,submitContribution} from '@/server/contributions/service';
import {ContentError} from '@/features/authoring/document';
import {track} from '@/server/analytics/track';
type Context={params:Promise<{id:string}>};
const headers={'Cache-Control':'no-store'};
// The authoring service allows only the lesson's author (or an admin) to read or change it.
async function limited(id:string){if(!(await consumeLimit(getPool(),`my-lesson:${id}`,60,3600)).allowed)throw new ContentError("You've saved a lot just now. Please try again in a little while.",429);}
export async function GET(request:Request,{params}:Context){try{const parent=await memberRequest(request);return Response.json(await getLesson(getPool(),parent.id,validId((await params).id)),{headers});}catch(error){return apiError(error);}}
export async function PUT(request:Request,{params}:Context){try{const parent=await memberRequest(request,true),body=await documentBody(request);await limited(parent.id);return Response.json(await saveLesson(getPool(),parent.id,validId((await params).id),body.document,body.editVersion),{headers});}catch(error){return apiError(error);}}
export async function POST(request:Request,{params}:Context){try{
  const parent=await memberRequest(request,true),body=await documentBody(request),id=validId((await params).id);await limited(parent.id);
  if(body.action==='duplicate')return Response.json(await duplicateLesson(getPool(),parent.id,id),{status:201,headers});
  if(body.action==='submit'){await submitContribution(getPool(),parent.id,id,body);track(getPool(),'my_lesson_submit',{headers:request.headers,actor:parent.id});return Response.json({submitted:true},{headers});}
  throw new ContentError('Choose what to do with this lesson.');
}catch(error){return apiError(error);}}
export async function DELETE(request:Request,{params}:Context){try{const parent=await memberRequest(request,true);return Response.json(await deleteContribution(getPool(),parent.id,validId((await params).id)),{headers});}catch(error){return apiError(error);}}
