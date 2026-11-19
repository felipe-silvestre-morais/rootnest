'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Crown} from 'lucide-react';
import {formatPrice,plans,type BillingInterval} from '@/config/plans';

// Confirms the mock subscription. No card is asked for: payment is not live yet.
export function CheckoutConfirm({interval}:{interval:BillingInterval}){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const price=interval==='month'?plans.premium.month:plans.premium.year;
  async function confirm(){
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'subscribe',interval})});
      if(!response.ok){setError((await response.json().catch(()=>({}))).message||"We couldn't start Premium. Please try again.");setBusy(false);return;}
      router.push('/account?subscribed=1');router.refresh();
    }catch{setError("We couldn't connect. Please try again.");setBusy(false);}
  }
  return <section className="settings-card checkout-card" aria-labelledby="checkout-title">
    <h1 id="checkout-title"><Crown size={26} aria-hidden="true"/>Premium, {interval==='month'?'monthly':'yearly'}</h1>
    <p className="plan-price"><strong>{formatPrice(price)}</strong> <span>{interval==='month'?'a month':'a year'}</span></p>
    <p className="checkout-test" role="note">Test mode: no payment is taken.</p>
    <p>Premium opens every lesson and path, with printing, downloads, answers and read-aloud audio. You can cancel at any time from your account.</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="button-row"><button type="button" className="button button-primary" onClick={confirm} disabled={busy}>{busy?'Starting Premium…':'Confirm'}</button>
      <Link className="button button-secondary" href={`/pricing/checkout?interval=${interval==='month'?'year':'month'}`}>Switch to {interval==='month'?'yearly':'monthly'}</Link></div>
  </section>;
}
