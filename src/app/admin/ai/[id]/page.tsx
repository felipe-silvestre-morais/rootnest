import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireAdmin,validId} from '@/server/authoring/http';
import {getGenerationRequest} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {ContentError} from '@/features/authoring/document';
import {activityStyles,pageTwoActivities,type ActivityStyle} from '@/features/ai/input';
import type {Checkpoint} from '@/server/ai/pipeline';
import type {Review} from '@/server/ai/prompts';
import {AutoRefresh,EvaluationForm,ResumeRequest} from '@/components/ai/pilot-controls';
import {StatusPill,money} from '@/components/ai/status';
import {AssetImage} from '@/components/studio/asset-image';
import {ButtonLink} from '@/components/ui/button';
export const metadata={title:'AI request'};
export const dynamic='force-dynamic';

const stageNames:Record<string,string>={input_moderation:'Input safety check',plan:'Lesson plan',plan_moderation:'Plan safety check',page_image:'Page image',image_moderation:'Image safety check',image_review:'Image review',lesson_details:'Lesson details',details_moderation:'Details safety check',path_outline:'Path plan',outline_moderation:'Path plan safety check',page_edit:'Page redraw',cover_image:'Path cover',read_aloud:'Read aloud'};
// Scrollable trace text must be keyboard-reachable.
function TraceText({label,children}:{label:string;children:string}){return <><h4>{label}</h4><pre className="trace-text" tabIndex={0} role="region" aria-label={label}>{children}</pre></>;}
const json=(value:unknown)=>typeof value==='string'?value:JSON.stringify(value,null,2);

export default async function AiRequestPage({params}:{params:Promise<{id:string}>}){
  const actor=await requireAdmin(),id=(await params).id;
  let data;
  try{validId(id);data=await getGenerationRequest(getPool(),actor.id,id);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const {request,attempts}=data,checkpoint=request.checkpoint as Checkpoint,details=checkpoint.details,legacy=checkpoint.plan,outline=checkpoint.outline,isPath=request.kind==='path',isUpload=request.kind==='upload',isRedraw=request.kind==='page_edit',isRefresh=request.kind==='details_refresh',isAudio=request.kind==='read_aloud',lessonLink=isRedraw||isRefresh||isAudio?request.input.revisionId as string:request.revision_id;
  // Requests made before pages were drawn first kept a text plan instead of details.
  const plan=details??legacy,alts=details?.alts??legacy?.pages.map(page=>page.alt)??[],pageCount=details?.alts.length??legacy?.pages.length??request.input.pageCount;
  const active=['queued','running'].includes(request.status),finished=['ready_for_review','blocked','failed','budget_stopped'].includes(request.status);
  const images=attempts.filter(a=>(a.stage==='page_image'||a.stage==='page_edit')&&a.asset_id),reviews=attempts.filter(a=>a.stage==='image_review'&&a.status==='succeeded');
  const byStage=Object.entries(attempts.reduce<Record<string,{cost:number;count:number;ms:number}>>((sum,a)=>{const s=sum[a.stage]??={cost:0,count:0,ms:0};s.cost+=a.cost??0;s.count++;s.ms+=a.latency_ms??0;return sum;},{}));
  const seconds=request.started_at&&request.completed_at?Math.round((new Date(request.completed_at).getTime()-new Date(request.started_at).getTime())/1000):null;
  return <div className="container studio-page"><AutoRefresh active={active}/>
    <header className="studio-title"><div><Link className="text-link" href="/admin/ai">← AI pilot</Link><h1>{isAudio?`Read-aloud audio for “${request.lesson_title??'a deleted lesson'}”`:isRedraw?`Redraw of page ${request.input.page}`:(isPath?outline?.path.title:plan?.lesson.title)??(request.input.goal||request.topic||'Lesson from uploaded pages')}</h1><p>{isUpload?<>{request.topic?`${request.subject} · ${request.topic} · Ages ${request.input.ageMin}–${request.input.ageMax} · `:'AI picks the subject, topic and ages · '}{request.input.assetIds.length} uploaded page{request.input.assetIds.length>1?'s':''}</>:<>{request.subject} · {request.topic} · Ages {request.input.ageMin}–{request.input.ageMax} · {isAudio?`${request.voice_model} · ${request.voice_name} voice${request.input.words?` · ${request.input.words} words`:''}`:isRedraw?`Page redraw · ${request.input.goal}`:isRefresh?`Details refresh · ${request.input.assetIds.length} page${request.input.assetIds.length>1?'s':''}`:isPath?`Learning path · ${outline?.lessons.length??request.input.lessonCount??"AI chooses the"} lessons`:<>{pageCount?<>{pageCount} page{pageCount>1?'s':''} · </>:null}{activityStyles[request.input.activityStyle as ActivityStyle]}</>}</>}</p></div></header>
    <section className="studio-section ai-outcome" aria-labelledby="ai-outcome-title"><div className="ai-status-heading"><h2 id="ai-outcome-title">Outcome</h2><StatusPill status={request.status} kind={request.kind}/></div>
      <p role="status">{active&&isAudio?'The voice is reading the script. This page updates automatically.':active?`The worker is preparing this ${isPath?'learning path':'lesson'}. This page updates automatically. If nothing changes, check that npm run ai:worker is running.`:request.outcome}</p>
      <dl className="metric-list"><div><dt>Total cost</dt><dd>{money(request.cost)}</dd></div><div><dt>Time</dt><dd>{seconds===null?'—':`${seconds} s`}</dd></div><div><dt>Provider calls</dt><dd>{attempts.length}</dd></div><div><dt>Provider · prompts</dt><dd>{request.provider} · v{request.prompt_version}</dd></div></dl>
      <div className="ai-actions">{lessonLink&&<ButtonLink href={`/admin/lessons/${lessonLink}`}>{isRedraw||isRefresh||isAudio?'Open the lesson in Lesson Studio':'Open draft in Lesson Studio'}</ButtonLink>}{request.path_revision_id&&<ButtonLink href={`/admin/paths/${request.path_revision_id}`}>Open the path draft</ButtonLink>}{!isAudio&&['failed','budget_stopped','paused'].includes(request.status)&&<ResumeRequest id={request.id}/>}</div>
    </section>
    {images.length>0&&<section className="studio-section" aria-labelledby="ai-pages-title"><h2 id="ai-pages-title">Generated pages</h2>{reviews.length>0&&<p className="studio-help">This request was made while a second model still reviewed each page: spelling, facts, counts, safety, age fit and printability.</p>}
      <div className="ai-page-grid">{images.map(image=>{const review=reviews.find(r=>r.page_number===image.page_number&&r.iteration===image.iteration)?.response as Review|undefined;
        return <article key={image.id} className="ai-page-card" aria-label={`Page ${image.page_number}, version ${image.iteration}`}><h3>Page {image.page_number} · version {image.iteration}</h3><div className="page-file-thumbnail"><AssetImage id={image.asset_id} alt={alts[image.page_number-1]||`Generated page ${image.page_number}`}/></div>
          {review?<div className="ai-review"><p><span className={`status-pill verdict-${review.verdict}`}>{review.verdict==='pass'?'Passed':review.verdict==='revise'?'Revise':'Rejected'}</span> {review.summary}</p>
            <p className="ai-scores">{Object.entries(review.scores).map(([key,value])=>`${key} ${value}/5`).join(' · ')}</p>
            {review.issues.length>0&&<ul>{review.issues.map((issue,index)=><li key={index}><strong>{issue.severity} {issue.category.replace('_',' ')}:</strong> {issue.description}</li>)}</ul>}</div>:null}
        </article>;})}</div></section>}
    {plan&&<section className="studio-section" aria-labelledby="ai-plan-title"><h2 id="ai-plan-title">{details?'Lesson details':'Planned lesson data'}</h2>
      {details&&details.notes.length>0&&<div className="form-notice ai-length-notes"><p>Outside the length guide:</p><ul>{details.notes.map((note,i)=><li key={i}>{note}</li>)}</ul></div>}
      <dl className="ai-plan"><div><dt>Summary</dt><dd>{plan.lesson.description}</dd></div><div><dt>Learning goals</dt><dd><ul>{plan.lesson.objectives.map((item,i)=><li key={i}>{item}</li>)}</ul></dd></div>{plan.lesson.prerequisites.length>0&&<div><dt>What to know first</dt><dd><ul>{plan.lesson.prerequisites.map((item,i)=><li key={i}>{item}</li>)}</ul></dd></div>}<div><dt>Tags</dt><dd>{plan.lesson.tags.join(', ')||'—'}</dd></div>
        {alts.map((alt,i)=><div key={`alt-${i}`}><dt>Page {i+1} description</dt><dd>{alt}</dd></div>)}<div><dt>Parent guidance</dt><dd>{plan.lesson.parentGuidance}</dd></div><div><dt>Answers</dt><dd><ul>{plan.lesson.answers.map((item,i)=><li key={i}>{item}</li>)}</ul></dd></div>
        <div><dt>Fact checks</dt><dd><ul>{plan.factChecks.map((item,i)=><li key={i}><strong>{item.confidence}:</strong> {item.claim}{item.note?` — ${item.note}`:''}</li>)}</ul></dd></div></dl></section>}
    {outline&&<section className="studio-section" aria-labelledby="ai-outline-title"><h2 id="ai-outline-title">Learning path plan</h2>
      {outline.notes.length>0&&<div className="form-notice ai-length-notes"><p>Outside the length guide:</p><ul>{outline.notes.map((note,i)=><li key={i}>{note}</li>)}</ul></div>}
      <dl className="ai-plan"><div><dt>Summary</dt><dd>{outline.path.description}</dd></div><div><dt>Learning goal</dt><dd>{outline.path.goal}</dd></div>{(outline.path.prerequisites??[]).length>0&&<div><dt>Before you begin</dt><dd><ul>{outline.path.prerequisites.map((item,i)=><li key={i}>{item}</li>)}</ul></dd></div>}<div><dt>Tags</dt><dd>{outline.path.tags.join(', ')||'—'}</dd></div>
        <div><dt>Lessons</dt><dd><ol>{outline.lessons.map((lesson,i)=><li key={i}><strong>{lesson.title}</strong>{lesson.activityStyle&&<> ({activityStyles[lesson.activityStyle]} · {lesson.difficulty} · {lesson.paperSize} {lesson.orientation}{lesson.pageCount?` · ${lesson.pageCount} page${lesson.pageCount>1?'s':''}`:''})</>} {lesson.description}{lesson.pageOne&&<><br/>Page 1 covers: {lesson.pageOne.split('\n').join('; ')}</>}{lesson.pageTwoActivity&&<><br/>Page 2: {pageTwoActivities[lesson.pageTwoActivity]}{lesson.pageTwoIdea?` · ${lesson.pageTwoIdea}`:''}</>}</li>)}</ol></dd></div></dl></section>}
    {finished&&<section className="studio-section" aria-labelledby="ai-evaluation-title"><h2 id="ai-evaluation-title">Your evaluation</h2><p className="studio-help">Ratings feed the pilot analysis and the CSV export.</p><EvaluationForm id={request.id} initial={{rating:request.evaluation_rating,usable:request.evaluation_usable,notes:request.evaluation_notes}}/></section>}
    <section className="studio-section" aria-labelledby="ai-trace-title"><h2 id="ai-trace-title">Trace</h2>
      {byStage.length>0&&<div className="trace-scroll"><table className="trace-table"><caption className="sr-only">Cost and time by stage</caption><thead><tr><th scope="col">Stage</th><th scope="col">Calls</th><th scope="col">Cost</th><th scope="col">Provider time</th></tr></thead><tbody>{byStage.map(([stage,s])=><tr key={stage}><th scope="row">{stageNames[stage]}</th><td>{s.count}</td><td>{money(s.cost)}</td><td>{(s.ms/1000).toFixed(1)} s</td></tr>)}</tbody></table></div>}
      <ol className="trace-list">{attempts.map(a=><li key={a.id}><details><summary><span><strong>{stageNames[a.stage]}</strong>{a.page_number?` · page ${a.page_number}`:''}{a.iteration>1?` · version ${a.iteration}`:''}{a.try_number>1?` · try ${a.try_number}`:''}</span><span className={`trace-status trace-${a.status}`}>{a.status}</span><span>{a.cost===null?`~${money(a.estimated)}`:money(a.cost)}{a.cost_basis==='estimated'?' (est.)':''}</span><span>{a.latency_ms===null?'—':`${(a.latency_ms/1000).toFixed(1)} s`}</span></summary>
        <dl className="trace-detail"><div><dt>Model</dt><dd>{a.model} · {a.provider} · prompts v{a.prompt_version}</dd></div><div><dt>Tokens</dt><dd>text in {a.text_input_tokens} (cached {a.cached_input_tokens}) · image in {a.image_input_tokens} · out {a.output_tokens} · image out {a.image_output_tokens} · reasoning {a.reasoning_tokens}</dd></div>
          <div><dt>Cost</dt><dd>reserved {money(a.estimated)} · charged {a.cost===null?'—':money(a.cost)} ({a.cost_basis})</dd></div><div><dt>Provider request</dt><dd>{a.provider_request_id??'—'}</dd></div>{a.error&&<div><dt>Error</dt><dd>{a.error}</dd></div>}</dl>
        {a.system_prompt&&<TraceText label="System prompt">{a.system_prompt}</TraceText>}<TraceText label={a.stage==='page_image'||a.stage==='page_edit'?'Image prompt':a.stage==='read_aloud'?'Words sent to the voice':'Input'}>{a.user_prompt}</TraceText>
        <TraceText label="Parameters">{json(a.parameters)}</TraceText>{a.response!==null&&<TraceText label="Response">{json(a.response)}</TraceText>}
      </details></li>)}</ol></section>
  </div>;
}
