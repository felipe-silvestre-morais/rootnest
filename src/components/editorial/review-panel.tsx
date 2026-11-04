'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check,EyeOff,Globe,RotateCcw,ShieldAlert,Trash2,Undo2,X} from 'lucide-react';
import {aiChecklistItem,checklistItems,withdrawalCategories} from '@/features/editorial/checklist';
import {Button} from '../ui/button';
import {confirmAction} from '@/components/ui/confirm';

type Source={id:string;title:string;url:string;note:string};
type Revision={id:string;status:string;visibility:string;edit_version:number;origin:string;is_author:boolean};
async function send(url:string,method:string,body?:unknown){
  const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok){let message='That did not work. Please try again.';try{message=(await response.json()).message??message;}catch{}throw new Error(message);}
  return response.status===204?null:response.json();
}
function useAction(){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState('');
  async function run(task:()=>Promise<unknown>,success:string){setBusy(true);setError('');setDone('');
    try{await task();setDone(success);router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'That did not work.');}finally{setBusy(false);}}
  return {busy,error,done,run};
}
function Messages({error,done}:{error:string;done:string}){return <>{error&&<p className="form-error" role="alert">{error}</p>}{done&&<p className="form-notice" role="status">{done}</p>}</>;}

export function DecisionPanel({revision,sources,canReview,isAdmin}:{revision:Revision;sources:Source[];canReview:boolean;isAdmin:boolean}){
  const url=`/api/editorial/${revision.id}`,{busy,error,done,run}=useAction();
  const items=[...checklistItems,...(revision.origin==='ai'?[aiChecklistItem]:[])];
  const [checked,setChecked]=useState<Record<string,boolean>>({}),[noSources,setNoSources]=useState(false),[publish,setPublish]=useState(true),[reason,setReason]=useState(''),[category,setCategory]=useState('');
  const editable=['draft','pending'].includes(revision.status);
  if(revision.status==='pending'&&!canReview) return <section className="studio-section review-panel" aria-labelledby="decision-title"><h2 id="decision-title">Waiting for review</h2><p className="studio-help">Editing is paused while a reviewer looks at this revision.</p><Messages error={error} done={done}/>{revision.is_author&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>run(()=>send(url,'POST',{action:'return'}),'Returned to draft.')}><Undo2 size={16} aria-hidden="true"/>Return to draft</Button>}</section>;
  return <section className="studio-section review-panel" aria-labelledby="decision-title">
    {editable&&<SourceEditor revisionId={revision.id} sources={sources}/>}
    {revision.status==='pending'&&<form onSubmit={event=>{event.preventDefault();}}><h2 id="decision-title">Decision</h2>
      <fieldset className="review-checklist" disabled={busy}><legend>Quality checklist</legend>{items.map(item=><label key={item.key}><input type="checkbox" checked={!!checked[item.key]} onChange={event=>setChecked({...checked,[item.key]:event.target.checked})}/><span><strong>{item.label}</strong><small>{item.help}</small></span></label>)}
        {sources.length===0&&<label className="review-no-sources"><input type="checkbox" checked={noSources} onChange={event=>setNoSources(event.target.checked)}/><span><strong>No factual claims need a source</strong><small>For example, a colouring or open drawing activity.</small></span></label>}</fieldset>
      <label className="review-publish"><input type="checkbox" checked={publish} onChange={event=>setPublish(event.target.checked)} disabled={busy}/>Publish when approved</label>
      <div className="form-field"><label htmlFor="decision-reason">Note to the author</label><textarea id="decision-reason" rows={3} maxLength={2000} value={reason} onChange={event=>setReason(event.target.value)} disabled={busy}/><p className="field-help">Required when requesting changes or rejecting. Optional when approving.</p></div>
      <Messages error={error} done={done}/>
      <div className="review-actions">
        <Button type="button" disabled={busy} onClick={()=>run(()=>send(url,'POST',{action:'approve',checklist:{...checked,noSourcesNeeded:noSources},publish,reason,editVersion:revision.edit_version}),publish?'Approved and published.':'Approved. Not yet published.')}><Check size={17} aria-hidden="true"/>Approve</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={()=>run(()=>send(url,'POST',{action:'changes',reason,editVersion:revision.edit_version}),'Changes requested. The lesson is back with its author.')}><RotateCcw size={16} aria-hidden="true"/>Request changes</Button>
        <button type="button" className="text-link danger-link" disabled={busy} onClick={async()=>{if(await confirmAction({title:'Reject this lesson?',message:'It cannot be sent for review again. The author can duplicate it as a new lesson.',confirmLabel:'Reject lesson',danger:true}))run(()=>send(url,'POST',{action:'reject',reason,editVersion:revision.edit_version}),'Rejected.');}}><X size={15} aria-hidden="true"/>Reject</button>
      </div>
      {revision.is_author&&<p className="field-help">You wrote this lesson. Approving it is recorded as a self-review.</p>}
    </form>}
    {revision.status==='draft'&&<><h2 id="decision-title">Not submitted yet</h2><p className="studio-help">The author submits this draft from Lesson Studio. Sources added now stay with it.</p><Messages error={error} done={done}/></>}
    {revision.status==='rejected'&&<><h2 id="decision-title">Rejected</h2><p className="studio-help">This lesson stays as history. Duplicate it as a new lesson in the Lesson Studio to rework it.</p><Messages error={error} done={done}/></>}
    {revision.status==='approved'&&canReview&&<><h2 id="decision-title">{revision.visibility==='public'?'Published':'Approved, not published'}</h2>
      <p className="studio-help">{revision.visibility==='public'?'Anyone can preview and download this lesson.':'Only reviewers can see it until it is published.'}</p>
      {revision.visibility==='public'&&<div className="form-field"><label htmlFor="unpublish-reason">Reason to unpublish</label><input id="unpublish-reason" value={reason} maxLength={2000} onChange={event=>setReason(event.target.value)}/></div>}
      <Messages error={error} done={done}/>
      <div className="review-actions">{revision.visibility==='public'
        ?<Button type="button" variant="secondary" disabled={busy} onClick={()=>run(()=>send(url,'POST',{action:'unpublish',reason}),'Unpublished.')}><EyeOff size={16} aria-hidden="true"/>Unpublish</Button>
        :<Button type="button" disabled={busy} onClick={()=>run(()=>send(url,'POST',{action:'publish'}),'Published.')}><Globe size={16} aria-hidden="true"/>Publish</Button>}</div>
      <details className="withdraw-box"><summary><ShieldAlert size={16} aria-hidden="true"/>Withdraw this lesson</summary>
        <p className="studio-help">Withdrawal stops all public previews and downloads, including in existing plans. Files already downloaded cannot be recalled.</p>
        <div className="form-field"><label htmlFor="withdraw-category">Why</label><select id="withdraw-category" value={category} onChange={event=>setCategory(event.target.value)}><option value="">Choose a reason</option>{Object.entries(withdrawalCategories).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
        <div className="form-field"><label htmlFor="withdraw-reason">What is wrong</label><textarea id="withdraw-reason" rows={2} maxLength={2000} value={reason} onChange={event=>setReason(event.target.value)}/></div>
        <Button type="button" variant="secondary" disabled={busy} onClick={async()=>{if(await confirmAction({title:'Withdraw this lesson now?',message:'Families can no longer open it, including anyone who saved it.',confirmLabel:'Withdraw lesson',danger:true}))run(()=>send(url,'POST',{action:'withdraw',category,reason}),'Withdrawn.');}}>Withdraw lesson</Button></details></>}
    {revision.status==='withdrawn'&&<><h2 id="decision-title">Withdrawn</h2><p className="studio-help">Nothing from this lesson is served publicly.</p><Messages error={error} done={done}/>
      {isAdmin&&<><div className="form-field"><label htmlFor="reinstate-reason">Reason to reinstate</label><textarea id="reinstate-reason" rows={2} maxLength={2000} value={reason} onChange={event=>setReason(event.target.value)}/></div><Button type="button" variant="secondary" disabled={busy} onClick={()=>run(()=>send(url,'POST',{action:'reinstate',reason}),'Reinstated as approved.')}>Reinstate</Button></>}</>}
  </section>;
}

function SourceEditor({revisionId,sources}:{revisionId:string;sources:Source[]}){
  const {busy,error,done,run}=useAction(),[form,setForm]=useState({title:'',url:'',note:''});
  return <div className="source-editor"><h2>Sources</h2><p className="studio-help">Where the facts were checked. Sources freeze with the decision and carry into duplicates.</p>
    {sources.length===0?<p className="field-help">No sources recorded yet.</p>:<ul className="source-list">{sources.map(source=><li key={source.id}><div><strong>{source.title}</strong>{source.url&&<a className="text-link" href={source.url} target="_blank" rel="noreferrer noopener">{source.url}</a>}{source.note&&<p>{source.note}</p>}</div><button type="button" className="icon-button" disabled={busy} onClick={()=>run(()=>send(`/api/editorial/${revisionId}/sources?source=${source.id}`,'DELETE'),'Source removed.')} aria-label={`Remove source ${source.title}`}><Trash2 size={16} aria-hidden="true"/></button></li>)}</ul>}
    <form className="source-form" onSubmit={event=>{event.preventDefault();run(async()=>{await send(`/api/editorial/${revisionId}/sources`,'POST',form);setForm({title:'',url:'',note:''});},'Source added.');}}><fieldset disabled={busy}><legend className="sr-only">Add a source</legend>
      <div className="form-field"><label htmlFor="source-title">Source</label><input id="source-title" value={form.title} maxLength={200} required onChange={event=>setForm({...form,title:event.target.value})} placeholder="For example, a national curriculum page or atlas"/></div>
      <div className="form-field"><label htmlFor="source-url">Link (optional)</label><input id="source-url" type="url" value={form.url} maxLength={508} onChange={event=>setForm({...form,url:event.target.value})} placeholder="https://"/></div>
      <div className="form-field"><label htmlFor="source-note">What it confirms (optional)</label><input id="source-note" value={form.note} maxLength={600} onChange={event=>setForm({...form,note:event.target.value})}/></div>
      <Button type="submit" variant="secondary">Add source</Button></fieldset></form><Messages error={error} done={done}/></div>;
}

type Warning={severity:'notice'|'warning';message:string};
export function ReviewPrintChecks({revisionId}:{revisionId:string}){
  const [state,setState]=useState<{warnings?:Warning[];error?:string}>({});
  useEffect(()=>{let active=true;fetch(`/api/editorial/${revisionId}/print-check`).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.message);if(active)setState({warnings:data.warnings});}).catch(problem=>{if(active)setState({error:problem instanceof Error?problem.message:'Print checks are unavailable.'});});return()=>{active=false;};},[revisionId]);
  return <section className="print-checks" aria-labelledby="review-print-check" aria-live="polite"><h3 id="review-print-check">Print check</h3>
    {state.error?<p className="field-help">{state.error}</p>:!state.warnings?<p className="field-help">Checking resolution, fit and contrast…</p>:state.warnings.length===0?<p className="print-ok">Ready to print: sharp, well-fitted and readable in black and white.</p>:<ul>{state.warnings.map((warning,index)=><li key={index} className={`print-${warning.severity}`}>{warning.message}</li>)}</ul>}</section>;
}
