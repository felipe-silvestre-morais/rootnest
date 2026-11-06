import {apiError,documentBody,memberRequest,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {renderLesson} from '@/server/render/service';
import {renderLimitKey} from '@/server/render/http';
import {checkApproval,decide,reinstate,returnToDraft,setPublished,submitForReview,withdraw} from '@/server/editorial/service';
import {ContentError} from '@/features/authoring/document';
import {publishWaitingPaths} from '@/server/paths/service';
import {after} from 'next/server';
// One endpoint per revision for every workflow step; the service and database enforce who may do what.
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=await memberRequest(request,true),id=validId((await params).id),body=await documentBody(request),pool=getPool();
  switch(body.action){
    case 'submit':await submitForReview(pool,actor.id,id,body.editVersion);break;
    case 'return':await returnToDraft(pool,actor.id,id);break;
    case 'approve':{
      const decision={decision:'approve' as const,checklist:body.checklist,publish:body.publish,reason:body.reason,editVersion:body.editVersion};
      await checkApproval(pool,actor.id,id,decision);
      // Prove the exact revision renders as a watermarked PDF before it can be approved.
      await renderLesson(pool,getObjectStore(),actor.id,id,'pdf',renderLimitKey(request,actor.id));
      await decide(pool,actor.id,id,decision);break;}
    case 'changes':case 'reject':await decide(pool,actor.id,id,{decision:body.action,reason:body.reason,editVersion:body.editVersion});break;
    case 'publish':case 'unpublish':await setPublished(pool,actor.id,id,body.action==='publish',body.reason);break;
    case 'withdraw':await withdraw(pool,actor.id,id,body.category,body.reason);break;
    case 'reinstate':await reinstate(pool,actor.id,id,body.reason);break;
    default:throw new ContentError('Choose a review action.');
  }
  // A learning path waiting on its lessons publishes once the last one is approved. Its failure never undoes the lesson decision.
  if(body.action==='approve'||body.action==='publish')try{await publishWaitingPaths(pool,actor.id);}catch{/* Shown on the path when it tries again. */}
  // Warm page previews after publishing so the first catalogue visitors don't wait for rendering.
  if((body.action==='approve'&&body.publish===true)||body.action==='publish') after(async()=>{
    for(const kind of ['card-1','preview-1','preview-2'] as const){try{await renderLesson(pool,getObjectStore(),actor.id,id,kind,`actor:${actor.id}`);}catch{/* Page 2 may not exist; renders retry on request. */}}
  });
  return new Response(null,{status:204});
}catch(error){return apiError(error);}}
