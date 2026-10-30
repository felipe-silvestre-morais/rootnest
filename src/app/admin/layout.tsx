import Link from 'next/link';
import {ShieldCheck} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
// Every admin page carries this bar, so staff always know they are in the admin area.
export default async function AdminLayout({children}:{children:React.ReactNode}){
  const actor=await requireReviewer();
  return <><div className="admin-bar"><div className="container admin-bar-inner"><span className="admin-bar-label"><ShieldCheck size={16} aria-hidden="true"/>Admin area · {actor.role==='admin'?'Administrator':'Moderator'}</span>
    <nav aria-label="Admin"><Link href="/admin">Control centre</Link><Link href="/explore">Back to the family site</Link></nav></div></div>{children}</>;
}
