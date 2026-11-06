/* eslint-disable @next/next/no-img-element -- Page images are served by the signed media route. */
import Link from 'next/link';
import {ChevronDown,ClipboardCheck,FileImage,Sparkles,Users} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {reviewQueue,type ReviewDecision,type ReviewItem} from '@/server/editorial/service';
import {getPool} from '@/server/db/client';
import {filtered,reviewHref,reviewPageSize,reviewQuery,type ReviewQuery,type ReviewView} from '@/features/editorial/review-query';
import {aiChecklistItem,checklistItems,withdrawalCategories,type WithdrawalCategory} from '@/features/editorial/checklist';
import {actionLabels} from '@/components/editorial/history';
import {ReviewFilters} from '@/components/editorial/review-filters';
import {QuickApprove} from '@/components/editorial/quick-approve';
export const metadata={title:'Review queue'};
export const dynamic='force-dynamic';

const views:Record<ReviewView,{tile:string;title:string;empty:string}>={
  waiting:{tile:'Waiting for review',title:'Waiting for review',empty:'Nothing is waiting. Lovely.'},
  published:{tile:'Published',title:'Published',empty:'No lessons are published yet.'},
  private:{tile:'Approved, not public',title:'Approved, not public',empty:'No approved lessons are kept private.'},
  withdrawn:{tile:'Withdrawn',title:'Withdrawn',empty:'No lessons have been withdrawn.'},
  decisions:{tile:'Decisions this week',title:'All decisions',empty:'No decisions yet.'}
};
const checklistLabels:Record<string,string>={...Object.fromEntries(checklistItems.map(item=>[item.key,item.label])),[aiChecklistItem.key]:aiChecklistItem.label};
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{day:'numeric',month:'short',year:new Date(iso).getFullYear()===new Date().getFullYear()?undefined:'numeric',hour:'2-digit',minute:'2-digit'});
const day=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:new Date(iso).getFullYear()===new Date().getFullYear()?undefined:'numeric'});
const daysSince=(iso:string|null)=>iso?Math.floor((Date.now()-new Date(iso).getTime())/86_400_000):0;
function waited(iso:string|null){
  if(!iso) return 'Waiting';
  const days=daysSince(iso);
  return days<1?'Sent today':`Waiting ${days} ${days===1?'day':'days'}`;
}
const count=(n:number)=>n.toLocaleString('en-GB');

export default async function ReviewQueuePage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const actor=await requireReviewer(),query=reviewQuery(await searchParams),queue=await reviewQueue(getPool(),actor.id,query);
  const tiles:[ReviewView,number][]=[['waiting',queue.counts.waiting],['published',queue.counts.published],['private',queue.counts.private],['withdrawn',queue.counts.withdrawn],['decisions',queue.counts.week]];
  return <div className="container studio-page review-page"><header className="studio-title"><div><Link className="text-link" href={actor.role==='admin'?'/admin/lessons':'/account'}>← {actor.role==='admin'?'Lesson Studio':'Your account'}</Link><h1>Review queue</h1><p>Check each lesson carefully before families see it. Only reviewed lessons are published.</p></div><span className="studio-book"><ClipboardCheck size={42} aria-hidden="true"/></span></header>
    <nav className="review-tiles" aria-label="Review lists"><ul>{tiles.map(([view,n])=><li key={view}><Link href={reviewHref(query,{view,q:null,subject:null,age:null,made:null,sort:null,action:null,by:null})} aria-current={query.view===view?'page':undefined} className={`review-tile tile-${view}`}>
      <strong>{count(n)}</strong><span>{views[view].tile}</span></Link></li>)}</ul></nav>
    {query.view==='waiting'?<Overview query={query} queue={queue} admin={actor.role==='admin'}/>:<>
      <section className="studio-section" aria-labelledby="list-title"><div className="review-heading"><h2 id="list-title">{views[query.view].title}</h2><Link className="text-link" href="/admin/review">Back to the waiting queue</Link></div>
        <ReviewFilters query={query} subjects={queue.subjects}/>
        {queue.decisions?<><Result query={query} total={queue.decisions.total} noun={['decision','decisions']}/><Decisions items={queue.decisions.items} empty={filtered(query)?'No decisions match. Try fewer words or clear a filter.':views.decisions.empty}/><Pager query={query} total={queue.decisions.total}/></>
          :queue.list&&<><Result query={query} total={queue.list.total} noun={['lesson','lessons']}/><Rows items={queue.list.items} empty={filtered(query)?'No lessons match. Try fewer words or clear a filter.':views[query.view].empty}/><Pager query={query} total={queue.list.total}/></>}
      </section></>}
  </div>;
}
type Queue=Awaited<ReturnType<typeof reviewQueue>>;
function Overview({query,queue,admin}:{query:ReviewQuery;queue:Queue;admin:boolean}){
  const list=queue.list!,panels=queue.panels!;
  return <>
    <section className="studio-section" aria-labelledby="pending-title"><h2 id="pending-title">Waiting for review</h2><p className="studio-help">Families only see a lesson once someone has checked it. Start with the ones that have waited longest.</p>
      <ReviewFilters query={query} subjects={queue.subjects}/>
      <Result query={query} total={list.total} noun={['lesson','lessons']}/>
      <Rows admin={admin} items={list.items} empty={filtered(query)?'No waiting lessons match. Try fewer words or clear a filter.':views.waiting.empty}/>
      <Pager query={query} total={list.total}/></section>
    <div className="review-panels">{(['published','private','withdrawn'] as const).map(view=><section key={view} className="studio-section review-panel" aria-labelledby={`${view}-title`}>
      <div className="review-heading"><h2 id={`${view}-title`}>{views[view].title}</h2><span className="studio-state-count">{count(queue.counts[view])}</span></div>
      {panels[view].items.length?<ul className="review-mini">{panels[view].items.map(item=><li key={item.id}><Link href={`/admin/review/${item.id}`}>{item.title}</Link><span>{item.subject}{item.changedAt?` · ${day(item.changedAt)}`:''}</span></li>)}</ul>:<p className="studio-help">{views[view].empty}</p>}
      {queue.counts[view]>panels[view].items.length&&<Link className="text-link review-see-all" href={reviewHref(query,{view,q:null,subject:null,age:null,made:null,sort:null})}>See all {count(queue.counts[view])}</Link>}
    </section>)}</div>
    <section className="studio-section" aria-labelledby="recent-title"><div className="review-heading"><h2 id="recent-title">Recent decisions</h2><Link className="text-link" href={reviewHref(query,{view:'decisions',q:null,subject:null,age:null,made:null,sort:null})}>See all decisions</Link></div>
      <p className="studio-help">Open a decision to see the reason, the checklist and the sources.</p>
      <Decisions items={queue.decisions!.items} empty={views.decisions.empty}/></section>
  </>;
}
function Result({query,total,noun}:{query:ReviewQuery;total:number;noun:[string,string]}){
  const pages=Math.max(1,Math.ceil(total/reviewPageSize));
  return <p className="studio-result-count" role="status">{total===0?`No ${noun[1]}`:`${count(total)} ${total===1?noun[0]:noun[1]}`}{filtered(query)&&total?' match':''}{pages>1?` · page ${query.page} of ${pages}`:''}</p>;
}
function Maker({item}:{item:ReviewItem}){
  if(item.contributed) return <span className="studio-maker is-parent"><Users size={13} aria-hidden="true"/>From a parent</span>;
  if(item.origin==='ai') return <span className="studio-maker is-ai"><Sparkles size={13} aria-hidden="true"/>Made with AI</span>;
  return <span className="studio-maker">Rootnest team</span>;
}
// Admins can approve a waiting lesson from the queue; everyone else opens it to review.
function Rows({items,empty,admin=false}:{items:ReviewItem[];empty:string;admin?:boolean}){
  if(!items.length) return <p className="studio-help review-empty">{empty}</p>;
  return <ul className="review-rows">{items.map(item=>{
    const waiting=item.status==='pending',old=waiting&&daysSince(item.changedAt)>=7;
    return <li key={item.id}>
      <Link className="review-thumb" href={`/admin/review/${item.id}`} tabIndex={-1} aria-hidden="true">{item.image?<img src={item.image} alt="" decoding="async" loading="lazy"/>:<FileImage size={26}/>}</Link>
      <div className="review-row-body">
        <h3><Link href={`/admin/review/${item.id}`}>{item.title}</Link></h3>
        <p className="studio-card-meta">{item.subject} · Ages {item.ageMin}–{item.ageMax} · {item.pages} {item.pages===1?'page':'pages'}{item.revisionNumber>1?` · version ${item.revisionNumber}`:''}</p>
        <p className="studio-card-tags"><Maker item={item}/>{item.isAuthor&&<span className="review-mine">You wrote this</span>}</p>
      </div>
      <div className="review-row-side">
        {waiting?<span className={`review-wait${old?' is-old':''}`}>{waited(item.changedAt)}</span>:item.changedAt&&<span className="review-when">Decided {day(item.changedAt)}</span>}
        <Link className="text-link" href={`/admin/review/${item.id}`}>{waiting?'Review it':'Open'}<span className="sr-only">: {item.title}</span></Link>
        {waiting&&admin&&<QuickApprove id={item.id} title={item.title} editVersion={item.editVersion} ai={item.origin==='ai'} sources={item.sources} isAuthor={item.isAuthor}/>}
      </div>
    </li>;})}</ul>;
}
// Each decision opens in place; no script needed.
function Decisions({items,empty}:{items:ReviewDecision[];empty:string}){
  if(!items.length) return <p className="studio-help review-empty">{empty}</p>;
  return <ul className="review-decisions">{items.map(event=>{
    const label=`${actionLabels[event.action]??event.action}${event.action==='approved'&&event.toVisibility==='public'?' and published':''}`;
    const checked=Object.entries(event.checklist).filter(([key,value])=>value&&checklistLabels[key]);
    return <li key={event.id}><details>
      <summary><span className={`review-action action-${event.action}`}>{label}</span><span className="review-decision-title">{event.title}</span>
        <span className="review-decision-meta">{event.byMe?'You':event.actorName??'Another reviewer'} · {when(event.createdAt)}</span><ChevronDown className="review-chevron" size={18} aria-hidden="true"/></summary>
      <div className="review-decision-body">
        <dl>
          <div><dt>Decided by</dt><dd>{event.byMe?'You':event.actorName??'Another reviewer'}{event.selfReview&&<span className="status-pill status-paused">Self-review</span>}</dd></div>
          <div><dt>When</dt><dd>{when(event.createdAt)} · version {event.revisionNumber}</dd></div>
          {event.category&&<div><dt>Category</dt><dd>{withdrawalCategories[event.category as WithdrawalCategory]??event.category}</dd></div>}
          <div><dt>Reason</dt><dd>{event.reason?<span className="history-reason">“{event.reason}”</span>:'No reason written.'}</dd></div>
          {event.action==='approved'&&<>
            <div><dt>Checklist</dt><dd>{checked.length?<ul className="review-checks">{checked.map(([key])=><li key={key}>{checklistLabels[key]}</li>)}</ul>:'Not recorded.'}</dd></div>
            <div><dt>Sources</dt><dd>{event.sources.length?<ul className="review-checks">{event.sources.map((source,i)=><li key={i}>{source.url?<a href={source.url} rel="noreferrer noopener" target="_blank">{source.title}</a>:source.title}{source.note?` (${source.note})`:''}</li>)}</ul>
              :event.checklist.noSourcesNeeded?'None needed: no factual claims.':'None recorded.'}</dd></div>
          </>}
        </dl>
        {event.revisionId?<Link className="text-link" href={`/admin/review/${event.revisionId}`}>Open the lesson and its full history<span className="sr-only">: {event.title}</span></Link>:<p className="studio-help">This lesson has since been deleted.</p>}
      </div>
    </details></li>;})}</ul>;
}
function Pager({query,total}:{query:ReviewQuery;total:number}){
  const pages=Math.ceil(total/reviewPageSize);
  if(pages<=1) return null;
  const near=[...new Set([1,query.page-1,query.page,query.page+1,pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b);
  const link=(n:number)=>reviewHref(query,{page:n===1?null:String(n)});
  return <nav className="studio-pager" aria-label="Pages"><ul>
    <li>{query.page>1?<Link href={link(query.page-1)}>Previous</Link>:<span aria-disabled="true">Previous</span>}</li>
    {near.map((n,i)=><li key={n}>{i>0&&n-near[i-1]>1&&<span className="studio-pager-gap" aria-hidden="true">…</span>}<Link href={link(n)} aria-current={n===query.page?'page':undefined}><span className="sr-only">Page </span>{n}</Link></li>)}
    <li>{query.page<pages?<Link href={link(query.page+1)}>Next</Link>:<span aria-disabled="true">Next</span>}</li>
  </ul></nav>;
}
