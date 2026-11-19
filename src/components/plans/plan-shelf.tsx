'use client';
/* eslint-disable @next/next/no-img-element -- Watermarked previews are served by the authorised render route. */
import Link from 'next/link';
import {PremiumBadge} from '../premium/premium-badge';
import {useState,type ReactNode} from 'react';
import {Bookmark,BookOpen,CalendarCheck,CalendarPlus,PencilRuler,Route} from 'lucide-react';
import type {CatalogueLesson} from '@/server/catalogue/service';
import type {PathView} from '@/server/paths/service';
import {lessonPath} from '@/features/catalogue/filters';
import {pathHref} from '../paths/path-card';

export type ShelfItem={source:'saved'|'made';href?:string}&({kind:'lesson';revisionId:string;identityId:string;title:string;lesson:CatalogueLesson}|{kind:'path';revisionId:string;identityId:string;title:string;path:PathView});
type Tab='plan'|ShelfItem['source'];

function Thumb({kind,revisionId}:{kind:ShelfItem['kind'];revisionId?:string}){
  const [failed,setFailed]=useState(false),Icon=kind==='path'?Route:BookOpen;
  return <span className={`plan-card-art is-${kind}`} aria-hidden="true">{revisionId&&!failed?<img src={`/api/lessons/${revisionId}/preview?page=1&size=card`} alt="" loading="lazy" decoding="async" draggable={false} onError={()=>setFailed(true)}/>:<Icon size={24}/>}</span>;
}
// The short version of a lesson or path card, used everywhere on My Plan. Drag it onto a day.
export function PlanCard({kind,title,href,revisionId,lines,onDrag,premium=false,children}:{kind:ShelfItem['kind'];title:string;href?:string;revisionId?:string;lines:ReactNode;onDrag?:(event:React.DragEvent)=>void;premium?:boolean;children:ReactNode}){
  return <li draggable={!!onDrag} onDragStart={onDrag}><article className="plan-card"><Thumb kind={kind} revisionId={revisionId}/><div className="plan-card-copy"><h3>{href?<Link href={href} draggable={false}>{title}</Link>:title}{premium&&<> <PremiumBadge/></>}</h3>{lines}</div><div className="plan-card-actions">{children}</div></article></li>;
}
const about=(item:ShelfItem)=>item.kind==='lesson'?`Ages ${item.lesson.ageMin}–${item.lesson.ageMax}, ${item.lesson.minutes} min`:`${item.path.items.length} ${item.path.items.length===1?'lesson':'lessons'}, about ${item.path.minutes} min`;
const artOf=(item:ShelfItem)=>item.kind==='lesson'?(item.lesson.pages>0?item.revisionId:undefined):item.path.items[0]?.revisionId;

// One place for everything that can go on the calendar.
export function PlanShelf({planned,plannedCount,items,onPick,onDrag}:{planned:ReactNode;plannedCount:number;items:ShelfItem[];onPick:(item:ShelfItem)=>void;onDrag:(item:ShelfItem)=>void}){
  const [chosen,setChosen]=useState<Tab|null>(null),tab=chosen??(plannedCount?'plan':'saved'),count=(source:ShelfItem['source'])=>items.filter(item=>item.source===source).length,shown=items.filter(item=>item.source===tab);
  const tabs:{id:Tab;label:string;icon:typeof Bookmark;total:number}[]=[{id:'plan',label:'In My Plan',icon:CalendarCheck,total:plannedCount},{id:'saved',label:'Saved',icon:Bookmark,total:count('saved')},{id:'made',label:'Made by you',icon:PencilRuler,total:count('made')}];
  return <section className="plan-shelf" aria-labelledby="plan-shelf-title"><div className="plan-shelf-heading"><div><h2 id="plan-shelf-title">Add to your calendar</h2><p>Drag a card onto a day, or use Pick a day.</p></div>
    <div className="calendar-switch plan-shelf-tabs" role="group" aria-label="Show">{tabs.map(({id,label,icon:Icon,total})=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>setChosen(id)}><Icon size={15} aria-hidden="true"/>{label} ({total})</button>)}</div></div>
    {tab==='plan'?(plannedCount?<ul className="plan-cards">{planned}</ul>:<div className="plan-shelf-empty"><p>Nothing is waiting for a day.</p></div>)
    :shown.length?<ul className="plan-cards">{shown.map(item=><PlanCard key={item.revisionId} kind={item.kind} title={item.title} revisionId={artOf(item)} href={item.href??(item.kind==='lesson'?lessonPath(item.title,item.identityId):pathHref(item.title,item.identityId))} lines={<small>{about(item)}</small>} onDrag={event=>{event.dataTransfer.effectAllowed='copy';event.dataTransfer.setData('text/plain',item.title);onDrag(item);}}><button type="button" className="button button-secondary plan-pick" onClick={()=>onPick(item)}><CalendarPlus size={15} aria-hidden="true"/>{item.kind==='path'?'Pick days':'Pick a day'}<span className="sr-only"> for “{item.title}”</span></button></PlanCard>)}</ul>
    :<div className="plan-shelf-empty"><p>{tab==='saved'?'No saved lessons or paths to plan.':'Nothing you made is waiting to be planned.'}</p>{tab==='saved'?<Link className="text-link" href="/explore">Explore lessons</Link>:<Link className="text-link" href="/my-lessons/new">Make a lesson</Link>}</div>}
  </section>;
}
