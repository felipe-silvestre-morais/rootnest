import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {Check,Sparkles} from 'lucide-react';
import {requireAdmin,validId} from '@/server/authoring/http';
import {getGenerationRequest} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {ContentError} from '@/features/authoring/document';
import {CreatingArt} from '@/components/ai/creating-art';
import {AutoRefresh,ResumeRequest} from '@/components/ai/pilot-controls';
export const metadata={title:'Planning your path'};
export const dynamic='force-dynamic';

const steps=[{label:'Checking your request',stages:['input_moderation']},{label:'Planning the lessons',stages:['path_outline']},{label:'Checking the plan',stages:['outline_moderation']}];
const isOlderThan30Seconds=(date:string)=>Date.now()-new Date(date).getTime()>30000;
// Waits for the background worker, then opens the draft path with its planned lessons.
export default async function CreatingPathPage({params}:{params:Promise<{id:string}>}){
  const actor=await requireAdmin(),id=(await params).id;
  let data;
  try{validId(id);data=await getGenerationRequest(getPool(),actor.id,id);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const {request,attempts}=data;
  if(request.kind!=='path')redirect(`/admin/lessons/creating/${id}`);
  if(request.status==='ready_for_review'&&request.path_revision_id)redirect(`/admin/paths/${request.path_revision_id}`);
  const active=['queued','running'].includes(request.status),current=Math.max(0,...attempts.map(attempt=>steps.findIndex(step=>step.stages.includes(attempt.stage))));
  const waiting=request.status==='queued'&&isOlderThan30Seconds(request.created_at);
  return <div className="container studio-page ai-creating"><AutoRefresh active={active}/><section className="studio-section" aria-labelledby="creating-title">
    {active?<CreatingArt active/>:<span className="studio-book"><Sparkles size={42} aria-hidden="true"/></span>}
    {active?<><h1 id="creating-title">Planning your path</h1><p className="studio-help">This usually takes under a minute. The path opens here when it is ready. You can leave this page: a notice tells you when it is done.</p>
      <ol className="ai-creating-steps">{steps.map((step,index)=><li key={step.label} aria-current={request.status==='running'&&index===current?'step':undefined} className={index<current?'is-done':''}><span aria-hidden="true">{index<current?<Check size={16}/>:index+1}</span>{step.label}</li>)}</ol>
      {waiting&&<p className="form-notice">This path is still waiting to start. Check that the AI worker is running with <code>npm run ai:worker -- --watch</code>.</p>}</>:
    <><h1 id="creating-title">This path was not created</h1><p className="form-notice" role="status">{request.outcome||'The request stopped before the path was ready.'}</p>
      {['failed','budget_stopped','paused'].includes(request.status)&&<ResumeRequest id={id}/>}
      <p className="ai-create-manual"><Link className="text-link" href="/admin/paths/new">Start again</Link> <Link className="text-link" href={`/admin/ai/${id}`}>See what happened</Link></p></>}
  </section></div>;
}
