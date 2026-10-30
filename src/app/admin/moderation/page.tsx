import Link from 'next/link';
import {ShieldCheck} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {moderationQueue} from '@/server/community/service';
import {getPool} from '@/server/db/client';
import {ModerationQueue} from '@/components/community/moderation-queue';
export const metadata={title:'Moderation'};
export const dynamic='force-dynamic';
export default async function ModerationPage(){
  const actor=await requireReviewer(),queue=await moderationQueue(getPool(),actor.id);
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>Moderation</h1><p>Parent reports and comments waiting for a check. Be kind, be quick, and write down why.</p></div><span className="studio-book"><ShieldCheck size={42} aria-hidden="true"/></span></header>
    <ModerationQueue held={queue.held} reports={queue.reports}/>
  </div>;
}
