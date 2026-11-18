'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Crown} from 'lucide-react';
import {confirmAction} from '@/components/ui/confirm';
import type {Subscription} from '@/server/subscriptions/service';

// The parent's plan on the account page: free with a way to Premium, or Premium with a way to cancel.
export function PlanSection({subscription,staff,welcome}:{subscription:Subscription|null;staff:boolean;welcome:boolean}){
  const router=useRouter(),[current,setCurrent]=useState(subscription),[busy,setBusy]=useState(false),[status,setStatus]=useState(welcome&&subscription?'Welcome to Premium. Everything is open.':''),[error,setError]=useState('');
  async function cancel(){
    if(!await confirmAction({title:'Cancel Premium?',message:'Premium lessons and audio lock straight away. Your saved lessons and plan stay.',confirmLabel:'Cancel Premium',danger:true}))return;
    setBusy(true);setError('');setStatus('');
    try{
      const response=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel'})});
      if(!response.ok){setError((await response.json().catch(()=>({}))).message||"We couldn't cancel Premium. Please try again.");return;}
      setCurrent(null);setStatus("Premium cancelled. You're on the free plan.");router.replace('/account');router.refresh();
    }catch{setError("We couldn't connect. Please try again.");}finally{setBusy(false);}
  }
  const renews=current&&new Date(current.renewsAt).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  return <section className="settings-card plan-section" aria-labelledby="plan-title">
    <h2 id="plan-title">Your plan</h2>
    <p role="status" className={status?'plan-status':'sr-only'}>{status}</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {staff?<p>Your role already opens everything.</p>:current?<>
      <p className="plan-summary"><Crown size={18} aria-hidden="true"/><strong>Premium</strong> · {current.interval==='month'?'monthly':'yearly'} · renews on {renews}</p>
      <div className="button-row"><button type="button" className="button button-secondary" onClick={cancel} disabled={busy}>{busy?'Cancelling…':'Cancel Premium'}</button></div>
    </>:<>
      <p className="plan-summary"><strong>Free plan</strong></p>
      <p>Free lessons and paths are yours to print and teach. Premium opens every lesson, with answers and read-aloud audio.</p>
      <Link className="button button-primary" href="/pricing"><Crown size={17} aria-hidden="true"/>See Premium</Link>
    </>}
  </section>;
}
