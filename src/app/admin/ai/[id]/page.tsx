import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireAdmin,validId} from '@/server/authoring/http';
import {getGenerationRequest} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {ContentError} from '@/features/authoring/document';
import {activityStyles,type ActivityStyle} from '@/features/ai/input';
import type {Checkpoint} from '@/server/ai/pipeline';
import type {Review} from '@/server/ai/prompts';
import {AutoRefresh,EvaluationForm,ResumeRequest} from '@/components/ai/pilot-controls';
import {StatusPill,money} from '@/components/ai/status';
import {AssetImage} from '@/components/studio/asset-image';
import {ButtonLink} from '@/components/ui/button';
export const metadata={title:'AI request'};
export const dynamic='force-dynamic';

const stageNames:Record<string,string>={input_moderation:'Input safety check',plan:'Lesson plan',plan_moderation:'Plan safety check',page_image:'Page image',image_moderation:'Image safety check',image_review:'Image review'};
// Scrollable trace text must be keyboard-reachable.
function TraceText({label,children}:{label:string;children:string}){return <><h4>{label}</h4><pre className="trace-text" tabIndex={0} role="region" aria-label={label}>{children}</pre></>;}
const json=(value:unknown)=>typeof value==='string'?value:JSON.stringify(value,null,2);

export default async function AiRequestPage({params}:{params:Promise<{id:string}>}){
  const actor=await requireAdmin(),id=(await params).id;
  let data;
  try{validId(id);data=await getGenerationRequest(getPool(),actor.id,id);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const {request,attempts}=data,checkpoint=request.checkpoint as Checkpoint,plan=checkpoint.plan;
  const active=['queued','running'].includes(request.status),finished=['ready_for_review','blocked','failed','budget_stopped'].includes(request.status);
  const images=attempts.filter(a=>a.stage==='page_image'&&a.asset_id),reviews=attempts.filter(a=>a.stage==='image_review'&&a.status==='succeeded');
  const byStage=Object.entries(attempts.reduce<Record<string,{cost:number;count:number;ms:number}>>((sum,a)=>{const s=sum[a.stage]??={cost:0,count:0,ms:0};s.cost+=a.cost??0;s.count++;s.ms+=a.latency_ms??0;return sum;},{}));
  const seconds=request.started_at&&request.completed_at?Math.round((new Date(request.completed_at).getTime()-new Date(request.started_at).getTime())/1000):null;
  return <div className="container studio-page"><AutoRefresh active={active}/>
    <header className="studio-title"><div><Link className="text-link" href="/admin/ai">← AI pilot</Link><h1>{plan?.lesson.title??request.input.goal}</h1><p>{request.subject} · {request.topic} · Ages {request.input.ageMin}–{request.input.ageMax} · {request.input.pageCount} page{request.input.pageCount>1?'s':''} · {activityStyles[request.input.activityStyle as ActivityStyle]}</p></div></header>
    <section className="studio-section ai-outcome" aria-labelledby="ai-outcome-title"><div className="ai-status-heading"><h2 id="ai-outcome-title">Outcome</h2><StatusPill status={request.status}/></div>
      <p role="status">{active?'The worker is preparing this lesson. This page updates automatically. If nothing changes, check that npm run ai:worker is running.':request.outcome}</p>
      <dl className="metric-list"><div><dt>Total cost</dt><dd>{money(request.cost)}</dd></div><div><dt>Time</dt><dd>{seconds===null?'—':`${seconds} s`}</dd></div><div><dt>Provider calls</dt><dd>{attempts.length}</dd></div><div><dt>Provider · prompts</dt><dd>{request.provider} · v{request.prompt_version}</dd></div></dl>
      <div className="ai-actions">{request.revision_id&&<ButtonLink href={`/admin/lessons/${request.revision_id}`}>Open draft in Lesson Studio</ButtonLink>}{['failed','budget_stopped','paused'].includes(request.status)&&<ResumeRequest id={request.id}/>}</div>
    </section>
    {images.length>0&&<section className="studio-section" aria-labelledby="ai-pages-title"><h2 id="ai-pages-title">Generated pages and reviews</h2><p className="studio-help">The second agent compares each image with the plan: exact text, facts, counts, safety, age fit and printability.</p>
      <div className="ai-page-grid">{images.map(image=>{const review=reviews.find(r=>r.page_number===image.page_number&&r.iteration===image.iteration)?.response as Review|undefined;
        return <article key={image.id} className="ai-page-card" aria-label={`Page ${image.page_number}, version ${image.iteration}`}><h3>Page {image.page_number} · version {image.iteration}</h3><div className="page-file-thumbnail"><AssetImage id={image.asset_id} alt={plan?.pages[image.page_number-1]?.alt??`Generated page ${image.page_number}`}/></div>
          {review?<div className="ai-review"><p><span className={`status-pill verdict-${review.verdict}`}>{review.verdict==='pass'?'Passed':review.verdict==='revise'?'Revise':'Rejected'}</span> {review.summary}</p>
            <p className="ai-scores">{Object.entries(review.scores).map(([key,value])=>`${key} ${value}/5`).join(' · ')}</p>
            {review.issues.length>0&&<ul>{review.issues.map((issue,index)=><li key={index}><strong>{issue.severity} {issue.category.replace('_',' ')}:</strong> {issue.description}</li>)}</ul>}</div>:<p className="field-help">Review pending.</p>}
        </article>;})}</div></section>}
    {plan&&<section className="studio-section" aria-labelledby="ai-plan-title"><h2 id="ai-plan-title">Planned lesson data</h2>
      <dl className="ai-plan"><div><dt>Summary</dt><dd>{plan.lesson.description}</dd></div><div><dt>Learning goals</dt><dd><ul>{plan.lesson.objectives.map((item,i)=><li key={i}>{item}</li>)}</ul></dd></div><div><dt>Parent guidance</dt><dd>{plan.lesson.parentGuidance}</dd></div><div><dt>Answers</dt><dd><ul>{plan.lesson.answers.map((item,i)=><li key={i}>{item}</li>)}</ul></dd></div>
        <div><dt>Fact checks</dt><dd><ul>{plan.factChecks.map((item,i)=><li key={i}><strong>{item.confidence}:</strong> {item.claim}{item.note?` — ${item.note}`:''}</li>)}</ul></dd></div></dl></section>}
    {finished&&<section className="studio-section" aria-labelledby="ai-evaluation-title"><h2 id="ai-evaluation-title">Your evaluation</h2><p className="studio-help">Ratings feed the pilot analysis and the CSV export.</p><EvaluationForm id={request.id} initial={{rating:request.evaluation_rating,usable:request.evaluation_usable,notes:request.evaluation_notes}}/></section>}
    <section className="studio-section" aria-labelledby="ai-trace-title"><h2 id="ai-trace-title">Trace</h2>
      {byStage.length>0&&<div className="trace-scroll"><table className="trace-table"><caption className="sr-only">Cost and time by stage</caption><thead><tr><th scope="col">Stage</th><th scope="col">Calls</th><th scope="col">Cost</th><th scope="col">Provider time</th></tr></thead><tbody>{byStage.map(([stage,s])=><tr key={stage}><th scope="row">{stageNames[stage]}</th><td>{s.count}</td><td>{money(s.cost)}</td><td>{(s.ms/1000).toFixed(1)} s</td></tr>)}</tbody></table></div>}
      <ol className="trace-list">{attempts.map(a=><li key={a.id}><details><summary><span><strong>{stageNames[a.stage]}</strong>{a.page_number?` · page ${a.page_number}`:''}{a.iteration>1?` · version ${a.iteration}`:''}{a.try_number>1?` · try ${a.try_number}`:''}</span><span className={`trace-status trace-${a.status}`}>{a.status}</span><span>{a.cost===null?`~${money(a.estimated)}`:money(a.cost)}{a.cost_basis==='estimated'?' (est.)':''}</span><span>{a.latency_ms===null?'—':`${(a.latency_ms/1000).toFixed(1)} s`}</span></summary>
        <dl className="trace-detail"><div><dt>Model</dt><dd>{a.model} · {a.provider} · prompts v{a.prompt_version}</dd></div><div><dt>Tokens</dt><dd>text in {a.text_input_tokens} (cached {a.cached_input_tokens}) · image in {a.image_input_tokens} · out {a.output_tokens} · image out {a.image_output_tokens} · reasoning {a.reasoning_tokens}</dd></div>
          <div><dt>Cost</dt><dd>reserved {money(a.estimated)} · charged {a.cost===null?'—':money(a.cost)} ({a.cost_basis})</dd></div><div><dt>Provider request</dt><dd>{a.provider_request_id??'—'}</dd></div>{a.error&&<div><dt>Error</dt><dd>{a.error}</dd></div>}</dl>
        {a.system_prompt&&<TraceText label="System prompt">{a.system_prompt}</TraceText>}<TraceText label={a.stage==='page_image'?'Image prompt':'Input'}>{a.user_prompt}</TraceText>
        <TraceText label="Parameters">{json(a.parameters)}</TraceText>{a.response!==null&&<TraceText label="Response">{json(a.response)}</TraceText>}
      </details></li>)}</ol></section>
  </div>;
}
