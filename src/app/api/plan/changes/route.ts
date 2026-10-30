import {memberRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {lessonChanges,pathChanges} from '@/server/plans/progress';
// Spec 19: what an update would change, before the parent chooses it.
export async function GET(request:Request){try{
  const parent=await memberRequest(request),query=new URL(request.url).searchParams,to=validId(query.get('to')??'');
  const result=query.has('entry')?await pathChanges(getPool(),parent.id,validId(query.get('entry')??''),to):await lessonChanges(getPool(),parent.id,validId(query.get('assignment')??''),to);
  return Response.json(result,{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
