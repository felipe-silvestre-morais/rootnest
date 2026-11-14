import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {addToPlan,inPlan,myPlan,removeEntry,scheduleAssignment,schedulePath} from '@/server/plans/service';
import {track} from '@/server/analytics/track';
import {doAgain,markDone,undoDone} from '@/server/plans/progress';
import {planKind,validMoment,validPathSchedule} from '@/features/plans/calendar';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{
  const parent=await memberRequest(request),query=new URL(request.url).searchParams;
  if(query.has('kind'))return Response.json({inPlan:await inPlan(getPool(),parent.id,planKind(query.get('kind')),validId(query.get('id')??''))},{headers});
  return Response.json(await myPlan(getPool(),parent.id),{headers});
}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request),pool=getPool();
  if(!(await consumeLimit(pool,`plan:${parent.id}`,300,3600)).allowed)throw new ContentError("You've changed My Plan a lot just now. Please try again in a little while.",429);
  switch(body.action){
    case 'add':{
      const result=await addToPlan(pool,parent.id,{kind:planKind(body.kind),revisionId:validId(String(body.revisionId)),position:body.position,at:body.at?validMoment(body.at):undefined});
      // Undo re-adds an entry; it is not a new plan addition.
      if(body.undo!==true)track(pool,'plan_add',{headers:request.headers,actor:parent.id,dims:{kind:planKind(body.kind)}});
      return Response.json(result,{status:201,headers});
    }
    // Specs 18–19: progress and explicit updates, per assignment or path entry.
    case 'done':{const result=await markDone(pool,parent.id,validId(String(body.assignmentId)));track(pool,'lesson_done',{headers:request.headers,actor:parent.id});return Response.json(result,{headers});}
    case 'undo-done':return Response.json(await undoDone(pool,parent.id,validId(String(body.assignmentId))),{headers});
    case 'again':return Response.json(await doAgain(pool,parent.id,validId(String(body.assignmentId))),{headers});
    case 'schedule':return Response.json(await scheduleAssignment(pool,parent.id,validId(String(body.assignmentId)),body.at===null?null:validMoment(body.at)),{headers});
    case 'schedule-path':return Response.json(await schedulePath(pool,parent.id,validId(String(body.entryId)),validPathSchedule(body)),{headers});
    case 'remove':{const result=await removeEntry(pool,parent.id,validId(String(body.entryId)));track(pool,'plan_remove',{headers:request.headers,actor:parent.id});return Response.json(result,{headers});}
    default:throw new ContentError('Choose what to change in My Plan.');
  }
}catch(error){return apiError(error);}}
