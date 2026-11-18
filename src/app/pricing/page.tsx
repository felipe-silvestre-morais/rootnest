import {headers} from 'next/headers';
import {PricingPlans} from '@/components/premium/pricing-plans';
import {currentParent} from '@/server/auth/session';
import {getPool} from '@/server/db/client';
import {currentSubscription} from '@/server/subscriptions/service';
import {track} from '@/server/analytics/track';
export const metadata={title:'Plans and pricing',description:'Free lessons for everyone, and Premium for every lesson, path, answer and read-aloud.',alternates:{canonical:'/pricing'}};
export const dynamic='force-dynamic';
const faq=[
  ['Can I cancel?','Yes, at any time from your account.'],
  ['What happens to my saved Premium lessons if I cancel?','They stay in your library and plan, locked until you subscribe again.'],
  ['Is payment live?','Not yet. While we finish billing, subscribing is free and for testing.'],
] as const;
export default async function PricingPage(){
  const pool=getPool(),parent=await currentParent(),staff=parent?.role==='admin'||parent?.role==='moderator';
  const subscription=parent&&!staff?await currentSubscription(pool,parent.id):null;
  track(pool,'pricing_view',{headers:await headers(),actor:parent?.id});
  return <div className="container pricing-page">
    <header className="pricing-intro"><span className="section-kicker">Plans</span><h1>Learn together, your way.</h1><p>Many lessons are free for every family. Premium opens every lesson and path, with answers, printing and read-aloud audio.</p></header>
    <PricingPlans current={staff?'staff':subscription?'premium':'free'} signedIn={!!parent}/>
    <section className="pricing-faq" aria-labelledby="faq-title"><h2 id="faq-title">Questions</h2>
      <dl>{faq.map(([question,answer])=><div key={question}><dt>{question}</dt><dd>{answer}</dd></div>)}</dl></section>
  </div>;
}
