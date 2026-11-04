'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {CalendarCheck,CalendarPlus} from 'lucide-react';
import {authClient} from '@/lib/auth-client';
import type {PlanKind} from '@/features/plans/calendar';

// Puts a lesson or path in My Plan, ready to be given a day there.
export function AddToPlan({kind,id,revisionId}:{kind:PlanKind;id:string;revisionId:string}){
  const {data:session}=authClient.useSession(),actor=session?.user.id;
  const [state,setState]=useState<{actor:string;inPlan:boolean}|null>(null),[busy,setBusy]=useState(false),[added,setAdded]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(!actor)return;const controller=new AbortController();void fetch(`/api/plan?kind=${kind}&id=${id}`,{cache:'no-store',signal:controller.signal}).then(async response=>{if(response.ok)setState({actor,...await response.json()});}).catch(()=>{});return()=>controller.abort();},[actor,kind,id]);
  if(!actor)return <Link className="button button-secondary plan-add" href="/sign-in?next=/plan"><CalendarPlus size={16} aria-hidden="true"/>Sign in to plan</Link>;
  if(!state||state.actor!==actor)return null;
  async function add(){setBusy(true);setError('');
    try{const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'add',kind,revisionId})});const data=await response.json();if(!response.ok)throw new Error(data.message);
      setAdded(true);setState({actor:actor!,inPlan:true});}catch(error){setError(error instanceof Error?error.message:'Could not add this. Please try again.');}finally{setBusy(false);}}
  return <div className="plan-add-control">{state.inPlan?<Link className="button button-secondary plan-add" href="/plan"><CalendarCheck size={16} aria-hidden="true"/>In My Plan</Link>
    :<button type="button" className="button button-secondary plan-add" disabled={busy} onClick={add}><CalendarPlus size={16} aria-hidden="true"/>{busy?'Adding…':'Add to My Plan'}</button>}
    {added&&<p role="status" className="field-help">Added to My Plan. <Link className="text-link" href="/plan">Pick a day</Link></p>}{error&&<p role="alert" className="form-error">{error}</p>}</div>;
}
