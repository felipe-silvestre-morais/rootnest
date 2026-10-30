import Link from 'next/link';
import {ClipboardCheck} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {reviewQueue} from '@/server/editorial/service';
import {getPool} from '@/server/db/client';
import {RevisionStatus} from '@/components/editorial/history';
export const metadata={title:'Review queue'};
export const dynamic='force-dynamic';
type Item={id:string;title:string;revision_number:number;status:string;visibility:string;age_min:number;age_max:number;origin:string;is_author:boolean;contributed:boolean;subject:string;changed_at:string|null};
function List({items,empty}:{items:Item[];empty:string}){
  if(!items.length) return <p className="studio-help">{empty}</p>;
  return <ul className="ai-request-list">{items.map(item=><li key={item.id}><div><RevisionStatus status={item.status} visibility={item.visibility}/>{item.origin==='ai'&&<span className="status-pill status-queued">AI draft</span>}{item.contributed&&<span className="status-pill status-parent">From a parent</span>}<span className="studio-lesson-meta">{item.subject} · Ages {item.age_min}–{item.age_max} · revision {item.revision_number}{item.is_author?' · you wrote this':''}</span></div>
    <Link href={`/admin/review/${item.id}`}>{item.title}</Link>{item.changed_at&&<p>{item.status==='pending'?'Submitted':'Last decision'} {new Date(item.changed_at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</p>}</li>)}</ul>;
}
export default async function ReviewQueuePage(){
  const actor=await requireReviewer(),queue=await reviewQueue(getPool(),actor.id);
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href={actor.role==='admin'?'/admin/lessons':'/account'}>← {actor.role==='admin'?'Lesson Studio':'Your account'}</Link><h1>Review queue</h1><p>Check each lesson carefully before families see it. Only reviewed revisions are published.</p></div><span className="studio-book"><ClipboardCheck size={42} aria-hidden="true"/></span></header>
    <section className="studio-section" aria-labelledby="pending-title"><h2 id="pending-title">Waiting for review ({queue.pending.length})</h2><p className="studio-help">Oldest first.</p><List items={queue.pending} empty="Nothing is waiting. Lovely."/></section>
    <div className="ai-layout"><section className="studio-section" aria-labelledby="published-title"><h2 id="published-title">Published ({queue.published.length})</h2><List items={queue.published} empty="No lessons are published yet."/></section>
      <div><section className="studio-section" aria-labelledby="private-title"><h2 id="private-title">Approved, not published ({queue.approvedPrivate.length})</h2><List items={queue.approvedPrivate} empty="None."/></section>
        <section className="studio-section" aria-labelledby="withdrawn-title"><h2 id="withdrawn-title">Withdrawn ({queue.withdrawn.length})</h2><List items={queue.withdrawn} empty="None."/></section></div></div>
    <section className="studio-section" aria-labelledby="recent-title"><h2 id="recent-title">Recent decisions</h2>{queue.recent.length===0?<p className="studio-help">No decisions yet.</p>:<ul className="decision-list">{queue.recent.map(event=><li key={event.id}><span>{event.action.replace('_',' ')}</span>{event.revision_id?<Link href={`/admin/review/${event.revision_id}`}>{event.title}</Link>:<span>{event.title}</span>}<span className="studio-lesson-meta">revision {event.revision_number} · {event.by_me?'you':'another account'} · {new Date(event.created_at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</span></li>)}</ul>}</section>
  </div>;
}
