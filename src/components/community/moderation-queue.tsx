'use client';
import Link from 'next/link';
import {useId,useState} from 'react';
import {Button} from '@/components/ui/button';
import {resourceReportCategories,reviewReportCategories} from '@/features/community/reviews';
import {lessonPath,slugify} from '@/features/catalogue/filters';
import type {QueueReport,QueueReview} from '@/server/community/service';
import {Stars} from './stars';

const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
const categoryLabel=(category:string,review:boolean)=>((review?reviewReportCategories:resourceReportCategories) as Record<string,string>)[category]??category;
const publicHref=(kind:'lesson'|'path',title:string,id:string)=>kind==='lesson'?lessonPath(title,id):`/paths/${slugify(title)}-${id}`;

function useAction(){
  const [busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  // A decided item stays in place with its confirmation until the next visit.
  async function run(url:string,body:object,label:string){
    setBusy(true);setError('');setMessage('');
    try{const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message);setMessage(label);setDone(true);}
    catch(problem){setError(problem instanceof Error&&problem.message?problem.message:'That did not work. Please try again.');}finally{setBusy(false);}
  }
  return {busy:busy||done,error,message,run};
}
function HeldReview({review}:{review:QueueReview}){
  const field=useId(),action=useAction(),[note,setNote]=useState('');
  return <li className="moderation-item"><p className="studio-lesson-meta">{review.kind==='lesson'?'Lesson':'Path'} · <Link href={publicHref(review.kind,review.title,review.resourceId)}>{review.title}</Link> · {when(review.updatedAt)}</p>
    <p className="review-head"><Stars value={review.rating} size={16}/><span className="sr-only">{review.rating} out of 5 stars.</span></p><blockquote className="review-text">{review.comment}</blockquote>
    <div className="form-field"><label htmlFor={`${field}-note`}>Note for the parent <span className="optional">(needed to hide)</span></label><textarea id={`${field}-note`} rows={2} maxLength={1000} value={note} onChange={event=>setNote(event.target.value)}/></div>
    {action.error&&<p className="form-error" role="alert">{action.error}</p>}{action.message&&<p className="form-notice" role="status">{action.message}</p>}
    <div className="button-row"><Button type="button" disabled={action.busy} onClick={()=>action.run(`/api/admin/moderation/reviews/${review.id}`,{action:'publish',note},'Comment published.')}>Publish comment</Button><Button type="button" variant="secondary" disabled={action.busy} onClick={()=>action.run(`/api/admin/moderation/reviews/${review.id}`,{action:'hide',note},'Comment hidden.')}>Hide comment</Button></div>
  </li>;
}
function OpenReport({report}:{report:QueueReport}){
  const field=useId(),action=useAction(),[note,setNote]=useState(''),[hide,setHide]=useState(false),[stop,setStop]=useState(false);
  const target=report.target==='review'?'A parent comment':report.target==='lesson'?'Lesson':report.byParent?'Learning path shared by a parent':'Learning path';
  const editorial=report.target==='lesson'&&report.revisionId?`/admin/review/${report.revisionId}`:report.target==='path'&&report.revisionId&&!report.byParent?`/admin/paths/${report.revisionId}`:null;
  const kind=report.target==='review'?report.review?.kind:report.target;
  return <li className="moderation-item"><p className="studio-lesson-meta">{target} · {categoryLabel(report.category,report.target==='review')} · {when(report.createdAt)}</p>
    <h3>{report.resourceId&&kind?<Link href={publicHref(kind,report.title,report.resourceId)}>{report.title}</Link>:report.title}</h3>
    {report.review&&<><p className="review-head"><Stars value={report.review.rating} size={16}/><span className="sr-only">{report.review.rating} out of 5 stars.</span><span>Comment is {report.review.state}</span></p><blockquote className="review-text">{report.review.comment||'(Stars only)'}</blockquote></>}
    {report.details?<p className="report-details"><strong>What the parent noticed:</strong> {report.details}</p>:<p className="studio-help">No details given.</p>}
    {editorial&&<p><Link className="text-link" href={editorial}>Open the editorial page to correct or withdraw it →</Link></p>}
    <div className="form-field"><label htmlFor={`${field}-note`}>Decision note</label><textarea id={`${field}-note`} rows={2} maxLength={1000} value={note} onChange={event=>setNote(event.target.value)}/></div>
    {report.review&&report.review.state!=='hidden'&&<label className="checkbox-field"><input type="checkbox" checked={hide} onChange={event=>setHide(event.target.checked)}/><span>Also hide this comment (the note is shown to its author)</span></label>}
    {report.byParent&&<label className="checkbox-field"><input type="checkbox" checked={stop} onChange={event=>setStop(event.target.checked)}/><span>Also stop sharing this path. Families who saved it keep their copy, and the note is shown to the parent.</span></label>}
    {action.error&&<p className="form-error" role="alert">{action.error}</p>}{action.message&&<p className="form-notice" role="status">{action.message}</p>}
    <div className="button-row"><Button type="button" disabled={action.busy} onClick={()=>action.run(`/api/admin/moderation/reports/${report.id}`,{action:'resolve',note,hideReview:hide,stopSharing:stop},'Report resolved.')}>Resolve</Button><Button type="button" variant="secondary" disabled={action.busy} onClick={()=>action.run(`/api/admin/moderation/reports/${report.id}`,{action:'dismiss',note},'Report dismissed.')}>Dismiss</Button></div>
  </li>;
}
export function ModerationQueue({held,reports}:{held:QueueReview[];reports:QueueReport[]}){
  const open=reports.filter(report=>report.status==='open'),decided=reports.filter(report=>report.status!=='open').slice(0,20);
  return <>
    <section className="studio-section" aria-labelledby="reports-title"><h2 id="reports-title">Open reports ({open.length})</h2><p className="studio-help">Newest first. Withdraw unsafe or wrong lessons from their editorial page.</p>
      {open.length?<ul className="moderation-list">{open.map(report=><OpenReport key={report.id} report={report}/>)}</ul>:<p className="studio-help">No open reports. Lovely.</p>}</section>
    <section className="studio-section" aria-labelledby="held-title"><h2 id="held-title">Comments waiting for a check ({held.length})</h2><p className="studio-help">Held automatically for links, contact details or unkind words. Their stars already count.</p>
      {held.length?<ul className="moderation-list">{held.map(review=><HeldReview key={review.id} review={review}/>)}</ul>:<p className="studio-help">Nothing is waiting.</p>}</section>
    <section className="studio-section" aria-labelledby="decided-title"><h2 id="decided-title">Recent decisions</h2>{decided.length?<ul className="decision-list">{decided.map(report=><li key={report.id}><span>{report.status}</span><span>{report.title} · {categoryLabel(report.category,report.target==='review')}</span><span className="studio-lesson-meta">{report.resolution} · {report.resolvedAt?when(report.resolvedAt):''}</span></li>)}</ul>:<p className="studio-help">No decisions yet.</p>}</section>
  </>;
}
