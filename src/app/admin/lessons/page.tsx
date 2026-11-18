/* eslint-disable @next/next/no-img-element -- Page images are served by the signed media route. */
import Link from 'next/link';
import {PremiumBadge} from '@/components/premium/premium-badge';
import {AlertTriangle,BookOpen,ClipboardCheck,Plus,Route,Sparkles,Users} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {listTopics,searchStudio,studioPageSize,studioQuery,studioStates,type StudioLesson,type StudioQuery,type StudioState} from '@/server/authoring/service';
import {getPool} from '@/server/db/client';
import {lessonTypes,type LessonType} from '@/features/authoring/document';
import {lessonPath} from '@/features/catalogue/filters';
import {ButtonLink} from '@/components/ui/button';
import {SubjectArt,artFor} from '@/components/discovery-choices';
import {StudioFilters} from '@/components/studio/studio-filters';
import {DeleteContribution} from '@/components/studio/delete-contribution';
export const metadata={title:'Lesson Studio'};
export const dynamic='force-dynamic';

const stateLabels:Record<StudioState,string>={all:'All',review:'Needs review',changes:'Changes requested',draft:'Drafts',private:'Approved, not public',published:'Published',rejected:'Rejected',withdrawn:'Withdrawn'};
const badgeLabels:Record<Exclude<StudioState,'all'>,string>={review:'In review',changes:'Changes requested',draft:'Draft',private:'Approved · not public',published:'Published',rejected:'Rejected',withdrawn:'Withdrawn'};
// States that wait on someone get a marker on their tab.
const attention:StudioState[]=['review','changes'];
const day=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:new Date(iso).getFullYear()===new Date().getFullYear()?undefined:'numeric'});

function href(query:StudioQuery,changes:Partial<Record<'state'|'page',string|null>>){
  const params=new URLSearchParams(),next={q:query.q,state:query.state==='all'?null:query.state,subject:query.subject,topic:query.topic,age:query.age?String(query.age):null,type:query.kind,made:query.made,sort:query.sort==='recent'?null:query.sort,page:null as string|null,...changes};
  for(const [key,value] of Object.entries(next))if(value)params.set(key,value);
  return params.size?`/admin/lessons?${params}`:'/admin/lessons';
}
export default async function StudioPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const actor=await requireAdmin(),raw=await searchParams,deleted=raw.deleted==='1',query=studioQuery(raw),pool=getPool();
  const [{items,counts},topics]=await Promise.all([searchStudio(pool,actor.id,query),listTopics(pool,actor.id)]);
  const total=counts[query.state]??0,pages=Math.max(1,Math.ceil(total/studioPageSize));
  const filtered=!!(query.q||query.subject||query.topic||query.age||query.kind||query.made);
  return <div className="container studio-page studio-shelf"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>The Lesson Studio</h1><p>Every lesson on Entrello, from first draft to published. Find one, see where it stands, and open it.</p></div><span className="studio-book"><BookOpen size={44} aria-hidden="true"/></span></header>
    <div className="studio-list-actions studio-shelf-actions"><ButtonLink href="/admin/lessons/new"><Plus size={18} aria-hidden="true"/>Create a lesson</ButtonLink><ButtonLink href="/admin/review" variant="secondary"><ClipboardCheck size={18} aria-hidden="true"/>Review queue</ButtonLink><ButtonLink href="/admin/ai" variant="secondary"><Sparkles size={18} aria-hidden="true"/>AI pilot</ButtonLink></div>
    <nav className="studio-states" aria-label="Lesson states"><ul>{studioStates.map(state=><li key={state}><Link href={href(query,{state:state==='all'?null:state})} aria-current={query.state===state?'page':undefined} className={`state-${state}`}>
      {attention.includes(state)&&(counts[state]??0)>0&&<span className="studio-state-dot" aria-hidden="true"/>}{stateLabels[state]}<span className="studio-state-count">{(counts[state]??0).toLocaleString('en-GB')}</span></Link></li>)}</ul></nav>
    {deleted&&<p className="form-notice" role="status">Lesson deleted.</p>}
    <StudioFilters query={query} topics={topics}/>
    <p className="studio-result-count" role="status">{total===0?'No lessons':`${total.toLocaleString('en-GB')} ${total===1?'lesson':'lessons'}`}{query.state!=='all'?` · ${stateLabels[query.state].toLowerCase()}`:''}{filtered?' match':''}{pages>1?` · page ${query.page} of ${pages}`:''}</p>
    {items.length?<ul className="studio-grid">{items.map(lesson=><StudioCard key={lesson.id} lesson={lesson}/>)}</ul>
      :<section className="studio-section studio-empty">{counts.all===0&&!filtered?<><h2>What will you discover together?</h2><p>Start with a clear idea, add an activity and bring it to life with an illustration.</p><ButtonLink href="/admin/lessons/new">Create a lesson</ButtonLink></>
        :<><h2>No lessons here</h2><p>{filtered?'Nothing matches this search and these filters. Try fewer words or clear a filter.':`There are no ${stateLabels[query.state].toLowerCase()} lessons right now.`}</p>{(filtered||query.state!=='all')&&<Link className="text-link" href="/admin/lessons">See every lesson</Link>}</>}</section>}
    {pages>1&&<Pager query={query} pages={pages}/>}
  </div>;
}
function StudioCard({lesson}:{lesson:StudioLesson}){
  const open=lesson.state==='review'?`/admin/review/${lesson.id}`:`/admin/lessons/${lesson.id}`;
  const maker=lesson.contributed?'From a parent':lesson.origin==='ai'?'Made with AI':'Entrello team';
  return <li className={`studio-card state-${lesson.state}`}>
    <Link className="studio-card-sheet" href={open} tabIndex={-1} aria-hidden="true">{lesson.image?<img src={lesson.image} alt="" decoding="async"/>:<span className="studio-card-art"><SubjectArt subject={artFor(lesson.subject,lesson.subjectIcon)}/></span>}</Link>
    <span className="studio-card-state">{badgeLabels[lesson.state]}</span>
    <div className="studio-card-body">
      <p className="studio-card-subject">{lesson.subject} · {lesson.topic}</p>
      <h3><Link href={open}>{lesson.title}</Link>{lesson.premium&&<> <PremiumBadge/></>}</h3>
      <p className="studio-card-meta">Ages {lesson.ageMin}–{lesson.ageMax} · {lessonTypes[lesson.activityType as LessonType]??lesson.activityType} · {lesson.pages} {lesson.pages===1?'page':'pages'}</p>
      <p className="studio-card-tags"><span className={`studio-maker ${lesson.contributed?'is-parent':lesson.origin==='ai'?'is-ai':''}`}>{lesson.contributed?<Users size={13} aria-hidden="true"/>:lesson.origin==='ai'?<Sparkles size={13} aria-hidden="true"/>:null}{maker}</span>
        {lesson.paths>0&&<span><Route size={13} aria-hidden="true"/>In {lesson.paths} {lesson.paths===1?'path':'paths'}</span>}
        {(lesson.missingImages||!lesson.pages)&&<span className="studio-warning"><AlertTriangle size={13} aria-hidden="true"/>{lesson.pages?'Page image missing':'No pages yet'}</span>}</p>
      <div className="studio-card-foot"><span>Changed {day(lesson.updatedAt)}</span>
        {lesson.state==='review'?<Link className="text-link" href={open}>Review it<span className="sr-only">: {lesson.title}</span></Link>
          :lesson.state==='published'?<Link className="text-link" href={lessonPath(lesson.title,lesson.lessonId)}>View live<span className="sr-only">: {lesson.title}</span></Link>:['draft','changes','rejected'].includes(lesson.state)&&!lesson.contributed?<DeleteContribution revisionId={lesson.id} title={lesson.title} api="/api/admin/lessons"/>:null}</div>
    </div>
  </li>;
}
// Previous, next, the first and last pages and the ones around this page.
function Pager({query,pages}:{query:StudioQuery;pages:number}){
  const near=[...new Set([1,query.page-1,query.page,query.page+1,pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b);
  const link=(n:number)=>href(query,{page:n===1?null:String(n)});
  return <nav className="studio-pager" aria-label="Pages"><ul>
    <li>{query.page>1?<Link href={link(query.page-1)}>Previous</Link>:<span aria-disabled="true">Previous</span>}</li>
    {near.map((n,i)=><li key={n}>{i>0&&n-near[i-1]>1&&<span className="studio-pager-gap" aria-hidden="true">…</span>}<Link href={link(n)} aria-current={n===query.page?'page':undefined}><span className="sr-only">Page </span>{n}</Link></li>)}
    <li>{query.page<pages?<Link href={link(query.page+1)}>Next</Link>:<span aria-disabled="true">Next</span>}</li>
  </ul></nav>;
}
