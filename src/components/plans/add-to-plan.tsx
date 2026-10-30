'use client';
import Link from 'next/link';
import {useEffect,useId,useState} from 'react';
import {CalendarCheck,CalendarPlus} from 'lucide-react';
import {authClient} from '@/lib/auth-client';
import {possessive,type PlanKind} from '@/features/plans/children';
import type {Membership} from '@/server/plans/service';

// "Add to my child's plan". Child details come from the parent's own API and never enter the URL.
export function AddToPlan({kind,id,revisionId}:{kind:PlanKind;id:string;revisionId:string}){
  const {data:session}=authClient.useSession(),actor=session?.user.id,name=useId();
  const [state,setState]=useState<{actor:string;enabled:boolean;children:Membership[]}|null>(null),[choice,setChoice]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState<{text:string;child:string}|null>(null),[error,setError]=useState('');
  const url=`/api/children?kind=${kind}&id=${id}`;
  async function load(){if(!actor)return;const response=await fetch(url,{cache:'no-store'});if(response.ok)setState({actor,...await response.json()});}
  useEffect(()=>{if(!actor)return;const controller=new AbortController();void fetch(url,{cache:'no-store',signal:controller.signal}).then(async response=>{if(response.ok)setState({actor,...await response.json()});}).catch(()=>{});return()=>controller.abort();},[actor,url]);
  if(!actor)return <Link className="button button-secondary plan-add" href="/sign-in?next=/plan"><CalendarPlus size={16} aria-hidden="true"/>Sign in to plan</Link>;
  if(!state||state.actor!==actor||!state.enabled)return null;
  const children=state.children,open=children.filter(child=>!child.inPlan),selected=children.length===1?children[0].id:choice;
  if(!children.length)return <Link className="button button-secondary plan-add" href="/plan"><CalendarPlus size={16} aria-hidden="true"/>Add a child to plan</Link>;
  async function add(){const child=children.find(item=>item.id===selected);if(!child)return setError('Choose a child first.');setBusy(true);setError('');setMessage(null);
    try{const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'add',kind,revisionId,childId:child.id})});const data=await response.json();if(!response.ok)throw new Error(data.message);
      setMessage({text:data.message,child:child.id});setChoice('');await load();}catch(error){setError(error instanceof Error?error.message:'Could not add this. Please try again.');}finally{setBusy(false);}}
  const feedback=<>{message&&<p role="status" className="field-help">{message.text} <Link className="text-link" href={`/plan/${message.child}`}>Open the plan</Link></p>}{error&&<p role="alert" className="form-error">{error}</p>}</>;
  if(children.length===1){const child=children[0];return <div className="plan-add-control">{child.inPlan?<Link className="button button-secondary plan-add" href={`/plan/${child.id}`}><CalendarCheck size={16} aria-hidden="true"/>In {possessive(child.nickname)} plan</Link>
    :<button type="button" className="button button-secondary plan-add" disabled={busy} onClick={add}><CalendarPlus size={16} aria-hidden="true"/>{busy?'Adding…':`Add to ${possessive(child.nickname)} plan`}</button>}{feedback}</div>;}
  return <fieldset className="plan-add-control plan-choice" disabled={busy}><legend><CalendarPlus size={16} aria-hidden="true"/>Add to my child&apos;s plan</legend>
    <div className="plan-choice-options">{children.map(child=><label key={child.id} className={`plan-child-chip child-${child.colour}`}><input type="radio" name={name} value={child.id} checked={selected===child.id} disabled={child.inPlan} onChange={()=>setChoice(child.id)}/><span>{child.nickname}{child.inPlan&&<small> · already in the plan</small>}</span></label>)}</div>
    {open.length?<button type="button" className="button button-secondary" onClick={add}>{busy?'Adding…':'Add to plan'}</button>:<p className="field-help">Already in every child&apos;s plan.</p>}{feedback}</fieldset>;
}
