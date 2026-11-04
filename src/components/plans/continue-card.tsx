'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {CalendarDays,CircleCheck,Clock3,Undo2} from 'lucide-react';
import {nextUp,whenLabel} from '@/features/plans/calendar';
import type {PlanEntry} from '@/server/plans/service';
import {calendarItems,lessonHref,useToday} from './plan-time';

// One calm card: the next lesson, plainly. No streaks, scores or nudges.
export function ContinueCard({entries,serverToday}:{entries:PlanEntry[];serverToday:string}){
  const router=useRouter(),today=useToday(serverToday),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[undo,setUndo]=useState<{id:string;title:string}|null>(null);
  const items=calendarItems(entries),next=nextUp(items,today),done=items.filter(item=>item.done).length;
  async function post(body:object){const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.message);}
  async function act(work:()=>Promise<string>){setBusy(true);setError('');try{setStatus(await work());router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not save that. Please try again.');}finally{setBusy(false);}}
  const finish=()=>next&&act(async()=>{await post({action:'done',assignmentId:next.id});setUndo({id:next.id,title:next.title});return `Marked “${next.title}” as done.`;});
  const back=()=>undo&&act(async()=>{await post({action:'undo-done',assignmentId:undo.id});setUndo(null);return `“${undo.title}” is no longer marked done.`;});
  return <article className="continue-card" aria-labelledby="continue-title">
    <header><div><h2 id="continue-title">Up next</h2><p>{items.length?`${done} of ${items.length} lessons done in My Plan`:'My Plan'}</p></div></header>
    {next?<div className="continue-next"><p className="subject-label">{next.from?`From “${next.from}”`:'Lesson'}</p><h3>{next.title}</h3>
      {next.scheduledFor&&<p className="continue-time"><CalendarDays size={15} aria-hidden="true"/>{whenLabel(next.scheduledFor,today)}</p>}<p className="continue-time"><Clock3 size={15} aria-hidden="true"/>About {next.minutes} min</p>
      <div className="button-row"><Link className="button button-primary" href={lessonHref(next)}>Open lesson<span className="sr-only"> “{next.title}”</span></Link><button type="button" className="button button-secondary" disabled={busy} onClick={finish}><CircleCheck size={16} aria-hidden="true"/>Mark done<span className="sr-only"> “{next.title}”</span></button></div></div>
    :<div className="continue-next"><p>{items.length?'Nothing else is planned. Lovely work together.':'My Plan is empty for now.'}</p><div className="button-row"><Link className="button button-primary" href="/explore">Find something new</Link></div></div>}
    <p role="status" className={status?'field-help':'sr-only'}>{status}{undo&&<> <button type="button" className="text-link" disabled={busy} onClick={back}><Undo2 size={14} aria-hidden="true"/>Undo</button></>}</p>{error&&<p role="alert" className="form-error">{error}</p>}
    <Link className="text-link" href="/plan">Open My Plan</Link>
  </article>;
}
