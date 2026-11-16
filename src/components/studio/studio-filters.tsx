'use client';
import {useEffect,useRef,useState,useTransition} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {Search,X} from 'lucide-react';
import {lessonTypes} from '@/features/authoring/document';
import type {StudioQuery} from '@/server/authoring/service';
type Topic={id:string;title:string;subjectId:string;subject:string};
// The search and filters live in the address, so Back works and a filtered view can be shared.
// Typing waits a moment before searching; every other change applies straight away.
export function StudioFilters({query,topics}:{query:StudioQuery;topics:Topic[]}){
  const router=useRouter(),path=usePathname(),[pending,start]=useTransition(),[text,setText]=useState(query.q),typed=useRef(query.q);
  const subjects=[...new Map(topics.map(topic=>[topic.subjectId,topic.subject])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  const shown=query.subject?topics.filter(topic=>topic.subjectId===query.subject):topics;
  function go(changes:Record<string,string|null>){
    const params=new URLSearchParams();
    const next={q:query.q,state:query.state==='all'?'':query.state,subject:query.subject,topic:query.topic,age:query.age?String(query.age):'',type:query.kind,made:query.made,sort:query.sort==='recent'?'':query.sort,...changes};
    for(const [key,value] of Object.entries(next))if(value)params.set(key,value);
    start(()=>router.replace(params.size?`${path}?${params}`:path,{scroll:false}));
  }
  // Back and forward change the address without typing; keep the box in step.
  useEffect(()=>{if(query.q!==typed.current){typed.current=query.q;setText(query.q);}},[query.q]);
  useEffect(()=>{if(text.trim()===typed.current)return;const timer=setTimeout(()=>{typed.current=text.trim();go({q:text.trim()});},300);return()=>clearTimeout(timer);});
  const filtered=!!(query.q||query.subject||query.topic||query.age||query.kind||query.made);
  return <div className="studio-filters" aria-busy={pending}>
    <div className="studio-search"><Search size={19} aria-hidden="true"/><label className="sr-only" htmlFor="studio-q">Search lessons</label>
      <input id="studio-q" type="search" value={text} placeholder="Search by title, summary, tag, topic or subject" autoComplete="off" maxLength={100} onChange={event=>setText(event.target.value)}/>
      {text&&<button type="button" className="studio-search-clear" aria-label="Clear the search" onClick={()=>{setText('');typed.current='';go({q:null});}}><X size={17}/></button>}</div>
    <div className="studio-filter-row">
      <Select id="studio-subject" label="Subject" value={query.subject??''} onChange={value=>go({subject:value,topic:null})}><option value="">All subjects</option>{subjects.map(([id,name])=><option key={id} value={id}>{name}</option>)}</Select>
      <Select id="studio-topic" label="Topic" value={query.topic??''} onChange={value=>go({topic:value})}><option value="">All topics</option>{shown.map(topic=><option key={topic.id} value={topic.id}>{query.subject?topic.title:`${topic.subject} · ${topic.title}`}</option>)}</Select>
      <Select id="studio-age" label="For age" value={query.age?String(query.age):''} onChange={value=>go({age:value})}><option value="">Any age</option>{Array.from({length:11},(_,i)=><option key={i} value={i+3}>{i+3} years</option>)}</Select>
      <Select id="studio-type" label="Lesson type" value={query.kind??''} onChange={value=>go({type:value})}><option value="">Any type</option>{Object.entries(lessonTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</Select>
      <Select id="studio-made" label="Made by" value={query.made??''} onChange={value=>go({made:value})}><option value="">Anyone</option><option value="ai">AI</option><option value="team">The Entrello team</option><option value="parent">A parent</option></Select>
      <Select id="studio-sort" label="Sort" value={query.sort} onChange={value=>go({sort:value==='recent'?null:value})}><option value="recent">{query.q?'Best match':'Recently changed'}</option><option value="oldest">Oldest change first</option><option value="title">Title A–Z</option></Select>
    </div>
    {filtered&&<button type="button" className="text-link studio-clear" onClick={()=>{setText('');typed.current='';go({q:null,subject:null,topic:null,age:null,type:null,made:null});}}>Clear search and filters</button>}
  </div>;
}
function Select({id,label,value,onChange,children}:{id:string;label:string;value:string;onChange:(value:string)=>void;children:React.ReactNode}){
  return <div className="studio-filter"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={event=>onChange(event.target.value)}>{children}</select></div>;
}
