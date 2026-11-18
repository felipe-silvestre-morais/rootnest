import Link from 'next/link';
import {redirect} from 'next/navigation';
import {ArrowLeft} from 'lucide-react';
import {CheckoutConfirm} from '@/components/premium/checkout-confirm';
import {currentParent} from '@/server/auth/session';
import {getPool} from '@/server/db/client';
import {viewerAccess} from '@/server/subscriptions/service';
import type {BillingInterval} from '@/config/plans';
export const metadata={title:'Go Premium',robots:{index:false}};
export const dynamic='force-dynamic';
// The mock checkout: payment isn't live yet, so confirming subscribes straight away.
export default async function CheckoutPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams,interval:BillingInterval=params.interval==='month'?'month':'year';
  const parent=await currentParent();
  if(!parent)redirect(`/sign-in?next=${encodeURIComponent(`/pricing/checkout?interval=${interval}`)}`);
  // Subscribers, and staff whose role already opens everything, have nothing to buy.
  if((await viewerAccess(getPool(),parent.id)).premium)redirect('/account');
  return <div className="container checkout-page">
    <Link href="/pricing" className="back-link"><ArrowLeft size={17} aria-hidden="true"/> Plans</Link>
    <CheckoutConfirm interval={interval}/>
  </div>;
}
