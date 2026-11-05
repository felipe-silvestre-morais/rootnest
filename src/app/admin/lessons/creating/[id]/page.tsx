import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {Check,Sparkles} from 'lucide-react';
import {requireAdmin,validId} from '@/server/authoring/http';
import {getGenerationRequest} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {ContentError} from '@/features/authoring/document';
import {CreatingArt} from '@/components/ai/creating-art';
import {AutoRefresh,ResumeRequest} from '@/components/ai/pilot-controls';
export const metadata={title:'Creating your lesson'};
export const dynamic='force-dynamic';

const lessonSteps=[{label:'Checking your request',stages:['input_moderation']},{label:'Drawing the pages',stages:['page_image','image_moderation']},{label:'Writing the lesson details',stages:['lesson_details','details_moderation']}];
const uploadSteps=[{label:'Checking your pages',stages:['input_moderation','image_moderation']},{label:'Reading the pages',stages:['lesson_details']},{label:'Checking the lesson details',stages:['details_moderation']}];
const isOlderThan30Seconds=(date:string)=>Date.now()-new Date(date).getTime()>30000;
// Waits for the background worker, then opens the finished draft in the editor.
export default async function CreatingLessonPage({params}:{params:Promise<{id:string}>}){
  const actor=await requireAdmin(),id=(await params).id;
  let data;
  try{validId(id);data=await getGenerationRequest(getPool(),actor.id,id);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const {request,attempts}=data;
  if(request.kind==='path')redirect(`/admin/paths/creating/${id}`);
  if(request.status==='ready_for_review'&&request.revision_id)redirect(`/admin/lessons/${request.revision_id}`);
  const steps=request.kind==='upload'?uploadSteps:lessonSteps;
  const active=['queued','running'].includes(request.status),current=Math.max(0,...attempts.map(attempt=>steps.findIndex(step=>step.stages.includes(attempt.stage))));
  const waiting=request.status==='queued'&&isOlderThan30Seconds(request.created_at);
  return <div className="container studio-page ai-creating"><AutoRefresh active={active}/><section className="studio-section" aria-labelledby="creating-title">
    {active?<CreatingArt active/>:<span className="studio-book"><Sparkles size={42} aria-hidden="true"/></span>}
    {active?<><h1 id="creating-title">Creating your lesson</h1><p className="studio-help">This usually takes a minute or two. The draft opens here when it is ready. You can leave this page: a notice tells you when it is done.</p>
      <ol className="ai-creating-steps">{steps.map((step,index)=><li key={step.label} aria-current={request.status==='running'&&index===current?'step':undefined} className={index<current?'is-done':''}><span aria-hidden="true">{index<current?<Check size={16}/>:index+1}</span>{step.label}</li>)}</ol>
      {waiting&&<p className="form-notice">This lesson is still waiting to start. Check that the AI worker is running with <code>npm run ai:worker -- --watch</code>.</p>}</>:
    <><h1 id="creating-title">This lesson was not created</h1><p className="form-notice" role="status">{request.outcome||'The request stopped before the lesson was ready.'}</p>
      {['failed','budget_stopped','paused'].includes(request.status)&&<ResumeRequest id={id}/>}
      <p className="ai-create-manual"><Link className="text-link" href={request.kind==='upload'?'/admin/lessons/new?upload=1':'/admin/lessons/new'}>Start again</Link> <Link className="text-link" href={`/admin/ai/${id}`}>See what happened</Link></p></>}
  </section></div>;
}
