import Link from 'next/link';
import {PartyPopper} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {adminOccasion} from '@/server/occasions/service';
import {getPool} from '@/server/db/client';
import {OccasionAdmin} from '@/components/occasions/occasion-admin';
export const metadata={title:'Site theme',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function AdminOccasionsPage(){
  const actor=await requireAdmin(),current=await adminOccasion(getPool(),actor.id);
  const when=current.updatedAt?new Date(current.updatedAt).toLocaleString('en-GB',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'}):null;
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>Site theme</h1><p>Dress Rootnest up for an occasion, such as Christmas, and turn it off again afterwards.{when&&<> Last changed {when}.</>}</p></div><span className="studio-book"><PartyPopper size={40} aria-hidden="true"/></span></header>
    <OccasionAdmin current={current.occasion}/></div>;
}
