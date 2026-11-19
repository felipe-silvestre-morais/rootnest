'use client';
import {useState} from 'react';
import Link from 'next/link';
import {Check,Crown,Sparkles} from 'lucide-react';
import {formatPrice,plans,yearlySaving,type BillingInterval} from '@/config/plans';

// The three plans side by side. Creator is shown for what is coming; it can't be chosen yet.
// current: the viewer's plan, so their own card says "Your plan" instead of offering it again.
export function PricingPlans({current,signedIn}:{current:'free'|'premium'|'staff';signedIn:boolean}){
  const [interval,setInterval]=useState<BillingInterval>('year');
  const premiumPrice=interval==='month'?plans.premium.month:plans.premium.year;
  const checkout=`/pricing/checkout?interval=${interval}`;
  const premiumHref=signedIn?checkout:`/sign-up?next=${encodeURIComponent(checkout)}`;
  const features=(items:string[])=><ul className="plan-features">{items.map(item=><li key={item}><Check size={17} aria-hidden="true"/>{item}</li>)}</ul>;
  return <>
    <div className="billing-toggle" role="group" aria-label="Billing">
      {(['month','year'] as const).map(value=><button key={value} type="button" aria-pressed={interval===value} onClick={()=>setInterval(value)}>{value==='month'?'Monthly':'Yearly'}{value==='year'&&<span className="billing-save">Save about {yearlySaving}%</span>}</button>)}
    </div>
    <div className="pricing-grid">
      <section className="plan-card" aria-labelledby="plan-free">
        <h2 id="plan-free">Free</h2>
        <p className="plan-price"><strong>{formatPrice(plans.free.price)}</strong></p>
        <p className="plan-blurb">Start learning together today.</p>
        {features(['Every free lesson and path','Page previews','My Plan and your library','Make and share your own lessons and paths'])}
        {current==='free'&&signedIn?<span className="button button-secondary is-current" aria-disabled="true">Your plan</span>:!signedIn?<Link className="button button-secondary" href="/sign-up">Join for free</Link>:null}
      </section>
      <section className="plan-card is-featured" aria-labelledby="plan-premium">
        <h2 id="plan-premium"><Crown size={22} aria-hidden="true"/>Premium</h2>
        <p className="plan-price"><strong>{formatPrice(premiumPrice)}</strong> <span>{interval==='month'?'a month':'a year'}</span></p>
        <p className="plan-blurb">{interval==='year'?`That's about ${formatPrice(Math.round(plans.premium.year/12*100)/100)} a month.`:`Or ${formatPrice(plans.premium.year)} a year, and save about ${yearlySaving}%.`}</p>
        {features(['Every lesson and path','Print and download everything','Answers and discussion notes','Read-aloud audio'])}
        {current==='premium'?<span className="button button-primary is-current" aria-disabled="true">Your plan</span>:current==='staff'?<span className="button button-secondary is-current" aria-disabled="true">Included with your role</span>:<Link className="button button-primary" href={premiumHref}><Crown size={17} aria-hidden="true"/>Go Premium</Link>}
      </section>
      <section className="plan-card is-coming" aria-labelledby="plan-creator">
        <p className="plan-label">Coming soon</p>
        <h2 id="plan-creator"><Sparkles size={22} aria-hidden="true"/>Creator</h2>
        <p className="plan-price"><strong>{formatPrice(plans.creator.month)}</strong> <span>a month</span></p>
        <p className="plan-blurb">For families who make their own.</p>
        {features(['Everything in Premium',`${plans.creator.credits} AI lesson credits a month to create lessons and paths with AI`])}
        <button type="button" className="button button-secondary" disabled>Coming soon</button>
      </section>
    </div>
  </>;
}
