'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {ArrowDown,ArrowUp,BookOpen,CircleCheck,RefreshCw,RotateCcw,Route,Sparkles,Trash2,Undo2} from 'lucide-react';
import {possessive} from '@/features/plans/children';
import type {ChildPlan,PlanEntry} from '@/server/plans/service';
import type {Assignment,LessonChanges,PathChanges} from '@/server/plans/progress';
import {Button} from '../ui/button';

const href=(entry:PlanEntry)=>entry.kind==='lesson'?`/lesson-revisions/${entry.revisionId}`:entry.own?`/my-paths/${entry.identityId}`:`/path-revisions/${entry.revisionId}`;
const day=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const times=(n:number)=>n===1?'once':n===2?'twice':`${n} times`;
type Last={kind:'removed';planId:string;entryKind:'lesson'|'path';revisionId:string;position:number;title:string}|{kind:'done';assignmentId:string;title:string};
type Changes={key:string;data:LessonChanges|PathChanges;apply:()=>Promise<string>};

// Words only: completion records what you did together, never mastery.
function doneLabel(item:Assignment){
  if(!item.done)return item.completions?`Done ${times(item.completions)} before`:null;
  return `${item.doneWithEarlier?'Done with an earlier version':'Done'} · ${item.completions>1?`${times(item.completions)}, last on`:''} ${day(item.lastCompletedAt!)}`.replace(/\s+/g,' ');
}
function ChangesPanel({changes,busy,onApply,onClose}:{changes:Changes;busy:boolean;onApply:()=>void;onClose:()=>void}){
  const data=changes.data;
  return <div className="update-panel" role="region" aria-label={`What changes in ${data.title}`}><h4><Sparkles size={16} aria-hidden="true"/>What changes{data.fromNumber?` from version ${data.fromNumber}`:''} to version {data.toNumber}</h4>
    {data.changes.length>0&&<dl className="change-list">{data.changes.map(change=><div key={change.label}><dt>{change.label}</dt><dd><span className="change-from">{change.from}</span> → <span>{change.to}</span></dd></div>)}</dl>}
    {data.kind==='lesson'&&<>{data.goalsAdded.length>0&&<><p className="change-heading">New learning goals</p><ul>{data.goalsAdded.map(goal=><li key={goal}>{goal}</li>)}</ul></>}{data.goalsRemoved.length>0&&<><p className="change-heading">Learning goals no longer included</p><ul>{data.goalsRemoved.map(goal=><li key={goal}>{goal}</li>)}</ul></>}</>}
    {data.kind==='path'&&<>{data.added.length>0&&<><p className="change-heading">Lessons added</p><ul>{data.added.map(title=><li key={title}>{title}</li>)}</ul></>}
      {data.removed.length>0&&<><p className="change-heading">Lessons removed</p><ul>{data.removed.map(item=><li key={item.title}>{item.title}{item.done?' (you did this one; it stays in the history)':''}</li>)}</ul></>}
      {data.updated.length>0&&<><p className="change-heading">Lessons with a newer version</p><ul>{data.updated.map(title=><li key={title}>{title}</li>)}</ul></>}
      {data.orderChanged&&<><p className="change-heading">New order</p><ol>{data.order.map(title=><li key={title}>{title}</li>)}</ol></>}</>}
    {data.notes.map(note=><p key={note} className="field-help">{note}</p>)}
    <div className="button-row"><Button type="button" disabled={busy} onClick={onApply}>Use the new version</Button><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Not now</Button></div></div>;
}

// The active plan. Changes go through /api/plan and reload this child's plan from the server.
export function PlanBoard({initial}:{initial:ChildPlan}){
  const router=useRouter(),[plan,setPlan]=useState(initial),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[last,setLast]=useState<Last|null>(null),[changes,setChanges]=useState<Changes|null>(null),[newPlan,setNewPlan]=useState(''),[title,setTitle]=useState(initial.plan.title);
  const name=possessive(plan.child.nickname);
  async function call(body:object){const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.message);return data;}
  async function reload(planId=plan.plan.id){const response=await fetch(`/api/plan?child=${plan.child.id}&plan=${planId}`,{cache:'no-store'});if(response.ok)setPlan(await response.json());}
  async function run(work:()=>Promise<string>,keep=false){setBusy(true);setError('');if(!keep)setLast(null);try{setStatus(await work());}catch(error){setError(error instanceof Error?error.message:'Could not change the plan. Please try again.');}finally{setBusy(false);}}
  const move=(entry:PlanEntry,to:number)=>run(async()=>{await call({action:'move',entryId:entry.id,position:to});await reload();return `Moved “${entry.title}” to position ${to} of ${plan.entries.length}.`;});
  const remove=(entry:PlanEntry)=>{if(entry.done>0&&!window.confirm(`Remove “${entry.title}”? Its progress (${entry.done} done) will be deleted too.`))return;
    void run(async()=>{const data=await call({action:'remove',entryId:entry.id});await reload();setLast({kind:'removed',planId:data.planId,entryKind:data.kind,revisionId:data.revisionId,position:data.position,title:data.title});return `Removed “${entry.title}” from ${name} plan.`;},true);};
  const done=(item:Assignment)=>run(async()=>{await call({action:'done',assignmentId:item.id});await reload();setLast({kind:'done',assignmentId:item.id,title:item.title});return `Marked “${item.title}” as done.`;},true);
  const again=(item:Assignment)=>run(async()=>{await call({action:'again',assignmentId:item.id});await reload();return `“${item.title}” is ready to do again. Its history is kept.`;});
  const undo=()=>last&&run(async()=>{
    if(last.kind==='done'){await call({action:'undo-done',assignmentId:last.assignmentId});await reload();return `“${last.title}” is no longer marked done.`;}
    await call({action:'add',undo:true,planId:last.planId,kind:last.entryKind,revisionId:last.revisionId,position:last.position});await reload();return `“${last.title}” is back in the plan.`;});
  async function show(key:string,url:string,apply:()=>Promise<string>){setBusy(true);setError('');try{const response=await fetch(url,{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.message);setChanges({key,data,apply});}catch(error){setError(error instanceof Error?error.message:'Could not load the changes.');}finally{setBusy(false);}}
  const showLesson=(item:Assignment)=>show(item.id,`/api/plan/changes?assignment=${item.id}&to=${item.update!.revisionId}`,async()=>{await call({action:'update-lesson',assignmentId:item.id,revisionId:item.update!.revisionId});return `“${item.title}” now uses the newer version. Past completions are kept.`;});
  const showPath=(entry:PlanEntry)=>show(entry.id,`/api/plan/changes?entry=${entry.id}&to=${entry.update!.revisionId}`,async()=>{await call({action:'update-path',entryId:entry.id,revisionId:entry.update!.revisionId});return `“${entry.title}” now uses the newer version. Progress is kept.`;});
  const apply=()=>changes&&run(async()=>{const message=await changes.apply();setChanges(null);await reload();return message;});
  const rename=(event:React.FormEvent)=>{event.preventDefault();void run(async()=>{await call({action:'rename-plan',planId:plan.plan.id,title});await reload();router.refresh();return 'Plan renamed.';});};
  const create=(event:React.FormEvent)=>{event.preventDefault();void run(async()=>{const data=await call({action:'create-plan',childId:plan.child.id,title:newPlan});setNewPlan('');await reload(data.id);router.refresh();return `“${newPlan.trim()}” is now ${name} active plan.`;});};
  const activate=()=>run(async()=>{await call({action:'activate-plan',planId:plan.plan.id});await reload();router.refresh();return `“${plan.plan.title}” is now ${name} active plan.`;});
  const view=(planId:string)=>run(async()=>{await reload(planId);const next=plan.plans.find(row=>row.id===planId);setTitle(next?.title??'');return `Showing “${next?.title}”.`;});
  const totals=plan.entries.reduce((sum,entry)=>({done:sum.done+entry.done,total:sum.total+entry.total}),{done:0,total:0});

  function lessonRow(item:Assignment,showTitle:boolean){
    const label=doneLabel(item);
    return <div className={`assignment${item.done?' is-done':''}`}>
      {showTitle&&<span className="assignment-title">{item.done&&<CircleCheck size={16} aria-hidden="true"/>}{item.state==='unavailable'?item.title:<Link href={`/lesson-revisions/${item.revisionId}`}>{item.title}</Link>}<span className="plan-step-time"> · {item.minutes} min</span></span>}
      {label&&<span className="done-label">{!showTitle&&item.done&&<CircleCheck size={16} aria-hidden="true"/>}{label}</span>}
      {item.state==='unavailable'&&<span className="availability-label">No longer available</span>}{item.state==='retired'&&<span className="availability-label">Retired from Explore · still yours to use</span>}
      <span className="assignment-actions">
        {!item.done&&item.state!=='unavailable'&&<button type="button" className="button button-secondary small-button" disabled={busy} onClick={()=>done(item)}><CircleCheck size={15} aria-hidden="true"/>Mark done<span className="sr-only"> “{item.title}”</span></button>}
        {item.done&&<button type="button" className="text-link" disabled={busy} onClick={()=>again(item)}><RotateCcw size={14} aria-hidden="true"/>Do it again<span className="sr-only"> “{item.title}”</span></button>}
        {item.update&&<button type="button" className="text-link update-link" disabled={busy} aria-expanded={changes?.key===item.id} onClick={()=>changes?.key===item.id?setChanges(null):showLesson(item)}><RefreshCw size={14} aria-hidden="true"/>Update available<span className="sr-only"> for “{item.title}”: see what changes</span></button>}
      </span>
      {changes?.key===item.id&&<ChangesPanel changes={changes} busy={busy} onApply={apply} onClose={()=>setChanges(null)}/>}
    </div>;
  }

  return <div className="plan-board">
    <div className="plan-toolbar"><div><p className="subject-label">{plan.plan.active?'Active plan':'Earlier plan'}</p><h2>{plan.plan.title}</h2><p>{plan.entries.length} {plan.entries.length===1?'item':'items'}{totals.total>0?` · ${totals.done} of ${totals.total} lessons done`:''}. Marking a lesson done records that you did it together. It isn&apos;t a test.</p></div>
      {plan.plans.length>1&&<div className="form-field"><label htmlFor="plan-choose">Show plan</label><select id="plan-choose" value={plan.plan.id} disabled={busy} onChange={e=>view(e.target.value)}>{plan.plans.map(row=><option key={row.id} value={row.id}>{row.title}{row.active?' (active)':''}</option>)}</select></div>}</div>
    {!plan.plan.active&&<div className="form-notice"><p>This is an earlier plan. New lessons are added to the active plan.</p><Button type="button" variant="secondary" disabled={busy} onClick={activate}>Make this the active plan</Button></div>}
    <p role="status" className={status?'form-notice':'sr-only'}>{status}{last&&<> <button type="button" className="text-link" disabled={busy} onClick={undo}><Undo2 size={15} aria-hidden="true"/>Undo</button></>}</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {plan.entries.length?<ol className="plan-entries">{plan.entries.map((entry,index)=>{const active=entry.assignments.filter(item=>!item.retired),history=entry.assignments.filter(item=>item.retired);
      return <li key={entry.id} className={`plan-entry is-${entry.kind}`}>
      <span className="plan-entry-icon" aria-hidden="true">{entry.kind==='path'?<Route size={26}/>:<BookOpen size={26}/>}</span>
      <div className="plan-entry-copy"><p className="subject-label">{index+1}. {entry.kind==='lesson'?'Lesson':entry.own?'My path':'Learning path'}{entry.kind==='path'&&entry.total>0?` · ${entry.done} of ${entry.total} done`:''}</p>
        <h3>{entry.state==='unavailable'?entry.title:<Link href={href(entry)}>{entry.title}</Link>}</h3>
        <p>{entry.state==='unavailable'?'No longer available. You can remove it, or use a newer version if one is offered.':`Ages ${entry.ageMin}–${entry.ageMax} · About ${entry.minutes} min${entry.kind==='path'?` · ${entry.total} lessons`:''}`}</p>
        {entry.state==='retired'&&<p className="availability-label">Retired from Explore · still available in this plan</p>}
        {entry.update&&<div className="update-note"><p><RefreshCw size={15} aria-hidden="true"/>A newer version of this path is available.</p><button type="button" className="text-link" disabled={busy} aria-expanded={changes?.key===entry.id} onClick={()=>changes?.key===entry.id?setChanges(null):showPath(entry)}>See what changes<span className="sr-only"> in “{entry.title}”</span></button></div>}
        {changes?.key===entry.id&&<ChangesPanel changes={changes} busy={busy} onApply={apply} onClose={()=>setChanges(null)}/>}
        {entry.kind==='lesson'&&active[0]&&lessonRow(active[0],false)}
        {entry.kind==='path'&&active.length>0&&<ol className="plan-steps">{active.map(item=><li key={item.id}>{lessonRow(item,true)}</li>)}</ol>}
        {history.length>0&&<details className="plan-history"><summary>Earlier lessons from this path ({history.length})</summary><ul>{history.map(item=><li key={item.id}>{item.title} · No longer in this path{item.lastCompletedAt?` · done on ${day(item.lastCompletedAt)}`:''}</li>)}</ul></details>}</div>
      <div className="path-step-actions"><button type="button" aria-label={`Move “${entry.title}” up`} disabled={busy||index===0} onClick={()=>move(entry,index)}><ArrowUp size={17}/></button><button type="button" aria-label={`Move “${entry.title}” down`} disabled={busy||index===plan.entries.length-1} onClick={()=>move(entry,index+2)}><ArrowDown size={17}/></button>
        <button type="button" className="text-link" disabled={busy} onClick={()=>remove(entry)}><Trash2 size={15} aria-hidden="true"/>Remove<span className="sr-only"> “{entry.title}”</span></button></div></li>;})}</ol>
    :<section className="library-empty"><BookOpen size={38} aria-hidden="true"/><h2>Nothing in this plan yet</h2><p>Open a lesson or learning path and choose <strong>Add to {name} plan</strong>.</p><Link className="button button-primary" href={`/explore?age=${plan.child.age}`}>Explore lessons for age {plan.child.age}</Link><Link className="text-link" href={`/paths?age=${plan.child.age}`}>Learning paths for age {plan.child.age}</Link></section>}
    <details className="plan-settings"><summary>Plan settings</summary>
      <form onSubmit={rename} className="inline-form"><div className="form-field"><label htmlFor="plan-title">Plan name</label><input id="plan-title" required maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/></div><Button type="submit" variant="secondary" disabled={busy}>Rename</Button></form>
      {plan.plans.length<10&&<form onSubmit={create} className="inline-form"><div className="form-field"><label htmlFor="plan-new">Start another plan</label><input id="plan-new" required maxLength={80} value={newPlan} onChange={e=>setNewPlan(e.target.value)} placeholder="For example, Autumn term"/><p className="field-help">The new plan becomes active. This one keeps everything in it.</p></div><Button type="submit" variant="secondary" disabled={busy}>Start plan</Button></form>}
    </details>
  </div>;
}
