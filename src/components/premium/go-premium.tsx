import Link from 'next/link';
import {Crown,Lock} from 'lucide-react';
import {formatPrice,plans} from '@/config/plans';
// Where a locked action points: pricing, through sign-up for visitors who aren't signed in.
export const premiumHref=(signedIn:boolean)=>signedIn?'/pricing':'/sign-up?next=%2Fpricing';
type Where='lesson'|'audio'|'path'|'plan'|'my-path';
const copy:Record<Where,{title:string;text:string}>={
  lesson:{title:'This is a Premium lesson.',text:`Go Premium for ${formatPrice(plans.premium.month)} a month to print it, download it, see the answers and listen.`},
  audio:{title:'Read-aloud is part of Premium.',text:'Premium families can listen to every lesson that has read-aloud audio.'},
  path:{title:'This is a Premium path.',text:'Go Premium to save it and add it to My Plan. Its free lessons are open to everyone.'},
  plan:{title:'This is a Premium lesson.',text:'Go Premium to open it from your plan.'},
  'my-path':{title:'This is a Premium lesson.',text:'Go Premium to add it to your own paths.'},
};
// A short panel, or one line with a link when compact.
export function GoPremium({where,signedIn,compact=false}:{where:Where;signedIn:boolean;compact?:boolean}){
  const {title,text}=copy[where],href=premiumHref(signedIn);
  if(compact)return <p className="go-premium is-compact"><Lock size={15} aria-hidden="true"/><span>{title}</span> <Link className="text-link" href={href}>Go Premium</Link></p>;
  return <section className="go-premium" aria-label="Premium">
    <span className="go-premium-icon" aria-hidden="true"><Crown size={22}/></span>
    <div><h2>{title}</h2><p>{text}</p>
      <Link className="button button-primary" href={href}><Crown size={17} aria-hidden="true"/>Go Premium</Link>
      {!signedIn&&<p className="field-help">Already a member? <Link className="text-link" href="/sign-in?next=%2Fpricing">Sign in</Link></p>}</div>
  </section>;
}
