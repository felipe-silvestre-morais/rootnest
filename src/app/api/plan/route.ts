import {after} from 'next/server';
import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {activatePlan,addToPlan,childPlan,createPlan,moveEntry,removeEntry,renamePlan} from '@/server/plans/service';
import {recordFunnel} from '@/server/beta/funnel';
import {doAgain,markDone,undoDone,updateAssignment,updatePathEntry} from '@/server/plans/progress';
import {planKind} from '@/features/plans/children';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
const optionalId=(value:unknown)=>value?validId(String(value)):undefined;
export async function GET(request:Request){try{
  const parent=await memberRequest(request),query=new URL(request.url).searchParams;
  const result=await childPlan(getPool(),parent.id,validId(query.get('child')??''),optionalId(query.get('plan'))??null);if(!result)throw new ContentError('This plan could not be found.',404);
  return Response.json(result,{headers});
}catch(error){return apiError(error);}}
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request),pool=getPool();
  if(!(await consumeLimit(pool,`plan:${parent.id}`,300,3600)).allowed)throw new ContentError("You've changed plans a lot just now. Please try again in a little while.",429);
  switch(body.action){
    case 'add':{
      const result=await addToPlan(pool,parent.id,{kind:planKind(body.kind),revisionId:validId(String(body.revisionId)),childId:optionalId(body.childId),planId:optionalId(body.planId),position:body.position});
      // Undo re-adds an entry; it is not a new plan addition.
      if(body.undo!==true)after(()=>recordFunnel(pool,'plan_add',request.headers));
      return Response.json(result,{status:201,headers});
    }
    // Specs 18–19: progress and explicit updates, per assignment or path entry.
    case 'done':{const result=await markDone(pool,parent.id,validId(String(body.assignmentId)));after(()=>recordFunnel(pool,'lesson_done',request.headers));return Response.json(result,{headers});}
    case 'undo-done':return Response.json(await undoDone(pool,parent.id,validId(String(body.assignmentId))),{headers});
    case 'again':return Response.json(await doAgain(pool,parent.id,validId(String(body.assignmentId))),{headers});
    case 'update-lesson':return Response.json(await updateAssignment(pool,parent.id,validId(String(body.assignmentId)),validId(String(body.revisionId))),{headers});
    case 'update-path':return Response.json(await updatePathEntry(pool,parent.id,validId(String(body.entryId)),validId(String(body.revisionId))),{headers});
    case 'move':return Response.json(await moveEntry(pool,parent.id,validId(String(body.entryId)),body.position),{headers});
    case 'remove':return Response.json(await removeEntry(pool,parent.id,validId(String(body.entryId))),{headers});
    case 'create-plan':return Response.json(await createPlan(pool,parent.id,validId(String(body.childId)),body.title),{status:201,headers});
    case 'activate-plan':return Response.json(await activatePlan(pool,parent.id,validId(String(body.planId))),{headers});
    case 'rename-plan':return Response.json(await renamePlan(pool,parent.id,validId(String(body.planId)),body.title),{headers});
    default:throw new ContentError('Choose what to change in this plan.');
  }
}catch(error){return apiError(error);}}
