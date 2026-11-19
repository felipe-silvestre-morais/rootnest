/* eslint-disable @next/next/no-img-element -- Page images are served by the signed media route. */
import Link from 'next/link';
import {PremiumBadge} from '@/components/premium/premium-badge';
import {AlertTriangle,Clock,Heart,Plus,Route,Sparkles,User} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {listTopics} from '@/server/authoring/service';
import {searchWorkshop,workshopPageSize,workshopQuery,workshopStates,type WorkshopPath,type WorkshopQuery,type WorkshopState} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
import {ButtonLink} from '@/components/ui/button';
import {SubjectArt,artFor} from '@/components/discovery-choices';
import {WorkshopFilters} from '@/components/paths/workshop-filters';
import {pathHref} from '@/components/paths/path-card';
export const metadata={title:'Path workshop'};
export const dynamic='force-dynamic';

const stateLabels:Record<WorkshopState,string>={all:'All',draft:'Drafts',waiting:'Waiting for lessons',problem:'Publishing stopped',published:'Published',private:'Not public',withdrawn:'Withdrawn'};
const badgeLabels:Record<Exclude<WorkshopState,'all'>,string>={draft:'Draft',waiting:'Waiting for lessons',problem:'Publishing stopped',published:'Published',private:'Approved · not public',withdrawn:'Withdrawn'};
// States that wait on someone get a marker on their tab.
const attention:WorkshopState[]=['waiting','problem'];
const day=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:new Date(iso).getFullYear()===new Date().getFullYear()?undefined:'numeric'});
const count=(n:number,one:string,many=`${one}s`)=>`${n} ${n===1?one:many}`;

function href(query:WorkshopQuery,changes:Partial<Record<'state'|'page',string|null>>){
  const params=new URLSearchParams(),next={q:query.q,state:query.state==='all'?null:query.state,subject:query.subject,age:query.age?String(query.age):null,size:query.size,needs:query.needs,made:query.made,sort:query.sort==='recent'?null:query.sort,page:null as string|null,...changes};
  for(const [key,value] of Object.entries(next))if(value)params.set(key,value);
  return params.size?`/admin/paths?${params}`:'/admin/paths';
}
// After Delete in the path editor: what happened to the path and its lessons.
function deletedNotice(params:Record<string,string|string[]|undefined>){
  if(params.deleted!=='1')return null;
  const count=(key:string)=>{const n=Number(params[key]);return Number.isInteger(n)&&n>0&&n<1000?n:0;},lessons=(n:number)=>`${n} ${n===1?'lesson':'lessons'}`;
  const removed=count('removed'),withdrawn=count('withdrawn');
  const parts=[params.hidden==='1'?'Path deleted. Families who saved or planned it keep it.':'Path deleted.',removed?`${lessons(removed)} deleted.`:'',withdrawn?`${lessons(withdrawn)} withdrawn.`:''];
  return <p role="status" className="form-notice">{parts.filter(Boolean).join(' ')}</p>;
}
export default async function WorkshopPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const actor=await requireReviewer(),query=workshopQuery(await searchParams),pool=getPool();
  const [{items,counts},topics]=await Promise.all([searchWorkshop(pool,actor.id,query),listTopics(pool,actor.id)]);
  const subjects=[...new Map(topics.map(topic=>[topic.subjectId as string,topic.subject as string])).entries()].map(([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name));
  const total=counts[query.state]??0,pages=Math.max(1,Math.ceil(total/workshopPageSize));
  const filtered=!!(query.q||query.subject||query.age||query.size||query.needs||query.made),isAdmin=actor.role==='admin';
  return <div className="container studio-page studio-shelf"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>The path workshop</h1><p>{isAdmin?'Every learning path, made by Entrello or by parents, from first plan to published. Find one, see what it still needs, and open it.':'Every learning path Entrello makes, from first plan to published. Find one, see what it still needs, and open it.'}</p></div><span className="studio-book"><Route size={44} aria-hidden="true"/></span></header>
    {deletedNotice(await searchParams)}
    {actor.role==='admin'&&<div className="studio-list-actions studio-shelf-actions"><ButtonLink href="/admin/paths/new"><Plus size={18} aria-hidden="true"/>Create a learning path</ButtonLink><ButtonLink href="/admin/lessons" variant="secondary">Lesson Studio</ButtonLink></div>}
    <nav className="studio-states" aria-label="Path states"><ul>{workshopStates.map(state=><li key={state}><Link href={href(query,{state:state==='all'?null:state})} aria-current={query.state===state?'page':undefined} className={`state-${state}`}>
      {attention.includes(state)&&(counts[state]??0)>0&&<span className="studio-state-dot" aria-hidden="true"/>}{stateLabels[state]}<span className="studio-state-count">{(counts[state]??0).toLocaleString('en-GB')}</span></Link></li>)}</ul></nav>
    <WorkshopFilters query={query} subjects={subjects} showMade={isAdmin}/>
    <p className="studio-result-count" role="status">{total===0?'No paths':`${total.toLocaleString('en-GB')} ${total===1?'path':'paths'}`}{query.state!=='all'?` · ${stateLabels[query.state].toLowerCase()}`:''}{filtered?' match':''}{pages>1?` · page ${query.page} of ${pages}`:''}</p>
    {items.length?<ul className="studio-grid">{items.map(path=><WorkshopCard key={path.id} path={path}/>)}</ul>
      :<section className="studio-section studio-empty">{counts.all===0&&!filtered?<><h2>No learning paths yet</h2><p>Plan one with AI, or put a few published lessons in a good order with a clear goal.</p>{actor.role==='admin'&&<ButtonLink href="/admin/paths/new">Create a learning path</ButtonLink>}</>
        :<><h2>No paths here</h2><p>{filtered?'Nothing matches this search and these filters. Try fewer words or clear a filter.':`There are no paths that are ${stateLabels[query.state].toLowerCase()} right now.`}</p>{(filtered||query.state!=='all')&&<Link className="text-link" href="/admin/paths">See every path</Link>}</>}</section>}
    {pages>1&&<Pager query={query} pages={pages}/>}
  </div>;
}
function WorkshopCard({path}:{path:WorkshopPath}){
  const open=`/admin/paths/${path.id}`,toMake=path.notGenerated,waiting=path.planned-path.notGenerated;
  return <li className={`studio-card state-${path.state}`}>
    <Link className="studio-card-sheet workshop-sheets" href={open} tabIndex={-1} aria-hidden="true">{path.images.length?path.images.map(image=><img key={image} src={image} alt="" decoding="async"/>):<span className="studio-card-art"><SubjectArt subject={artFor(path.subject,path.subjectIcon)}/></span>}</Link>
    <span className="studio-card-state">{badgeLabels[path.state]}</span>
    <div className="studio-card-body">
      <p className="studio-card-subject">{path.subject}</p>
      <h3><Link href={open}>{path.title}</Link>{path.premium&&<> <PremiumBadge/></>}</h3>
      <p className="studio-card-meta">Ages {path.ageMin}–{path.ageMax} · {count(path.lessons,'lesson')}{path.minutes?` · about ${path.minutes} min`:''}</p>
      <p className="studio-card-tags">{path.byParent&&<span className="studio-maker is-parent"><User size={13} aria-hidden="true"/>By a parent{path.parentName?`: ${path.parentName}`:''}</span>}
        {path.ai&&<span className="studio-maker is-ai"><Sparkles size={13} aria-hidden="true"/>Planned with AI</span>}
        {path.families>0&&<span><Heart size={13} aria-hidden="true"/>Used by {count(path.families,'family','families')}</span>}
        {toMake>0&&<span className="studio-warning"><AlertTriangle size={13} aria-hidden="true"/>{count(toMake,'lesson')} not generated</span>}
        {path.inReview>0&&<span className="studio-notice"><Clock size={13} aria-hidden="true"/>{path.inReview} in review</span>}
        {waiting-path.inReview>0&&<span><Clock size={13} aria-hidden="true"/>{count(waiting-path.inReview,'lesson')} being made or waiting</span>}
        {path.broken>0&&<span className="studio-warning"><AlertTriangle size={13} aria-hidden="true"/>{count(path.broken,'lesson')} no longer published</span>}</p>
      {path.problem&&<p className="workshop-problem">Publishing stopped: {path.problem}</p>}
      <div className="studio-card-foot"><span>Changed {day(path.updatedAt)}</span>
        {path.state==='published'?<Link className="text-link" href={pathHref(path.title,path.pathId)}>View live<span className="sr-only">: {path.title}</span></Link>:null}</div>
    </div>
  </li>;
}
// Previous, next, the first and last pages and the ones around this page.
function Pager({query,pages}:{query:WorkshopQuery;pages:number}){
  const near=[...new Set([1,query.page-1,query.page,query.page+1,pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b);
  const link=(n:number)=>href(query,{page:n===1?null:String(n)});
  return <nav className="studio-pager" aria-label="Pages"><ul>
    <li>{query.page>1?<Link href={link(query.page-1)}>Previous</Link>:<span aria-disabled="true">Previous</span>}</li>
    {near.map((n,i)=><li key={n}>{i>0&&n-near[i-1]>1&&<span className="studio-pager-gap" aria-hidden="true">…</span>}<Link href={link(n)} aria-current={n===query.page?'page':undefined}><span className="sr-only">Page </span>{n}</Link></li>)}
    <li>{query.page<pages?<Link href={link(query.page+1)}>Next</Link>:<span aria-disabled="true">Next</span>}</li>
  </ul></nav>;
}
