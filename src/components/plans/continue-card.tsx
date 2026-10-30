'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {CircleCheck,Clock3,Undo2} from 'lucide-react';
import {possessive} from '@/features/plans/children';
import type {ContinueCard as Card} from '@/server/plans/progress';

// One calm card per child: the next lesson, plainly. No streaks, scores or nudges.
export function ContinueCard({card}:{card:Card}){
  const router=useRouter(),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[undo,setUndo]=useState<{id:string;title:string}|null>(null);
  const name=possessive(card.child.nickname);
  async function post(body:object){const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.message);}
  async function act(work:()=>Promise<string>){setBusy(true);setError('');try{setStatus(await work());router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not save that. Please try again.');}finally{setBusy(false);}}
  const done=()=>card.next&&act(async()=>{const next=card.next!;await post({action:'done',assignmentId:next.assignmentId});setUndo({id:next.assignmentId,title:next.title});return `Marked “${next.title}” as done.`;});
  const back=()=>undo&&act(async()=>{await post({action:'undo-done',assignmentId:undo.id});setUndo(null);return `“${undo.title}” is no longer marked done.`;});
  return <article className={`continue-card child-${card.child.colour}`} aria-labelledby={`continue-${card.child.id}`}>
    <header><span className="child-avatar" aria-hidden="true">{card.child.nickname.slice(0,1).toUpperCase()}</span><div><h2 id={`continue-${card.child.id}`}>{card.next?`Up next for ${card.child.nickname}`:card.child.nickname}</h2><p>{card.total?`${card.done} of ${card.total} lessons done in “${card.planTitle}”`:card.planTitle}</p></div></header>
    {card.next?<div className="continue-next"><p className="subject-label">{card.next.from?`From “${card.next.from}”`:'Lesson'}</p><h3>{card.next.title}</h3><p className="continue-time"><Clock3 size={15} aria-hidden="true"/>About {card.next.minutes} min</p>
      <div className="button-row"><Link className="button button-primary" href={`/lesson-revisions/${card.next.revisionId}`}>Open lesson<span className="sr-only"> “{card.next.title}”</span></Link><button type="button" className="button button-secondary" disabled={busy} onClick={done}><CircleCheck size={16} aria-hidden="true"/>Mark done<span className="sr-only"> “{card.next.title}”</span></button></div></div>
    :<div className="continue-next"><p>{card.total?`Everything in ${name} plan is done. Lovely work together.`:`${name} plan is empty for now.`}</p><div className="button-row"><Link className="button button-primary" href={`/explore?age=${card.child.age}`}>Find something new</Link></div></div>}
    <p role="status" className={status?'field-help':'sr-only'}>{status}{undo&&<> <button type="button" className="text-link" disabled={busy} onClick={back}><Undo2 size={14} aria-hidden="true"/>Undo</button></>}</p>{error&&<p role="alert" className="form-error">{error}</p>}
    <Link className="text-link" href={`/plan/${card.child.id}`}>Open {name} plan</Link>
  </article>;
}
