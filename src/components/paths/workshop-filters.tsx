'use client';
import {useEffect,useRef,useState,useTransition} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {Search,X} from 'lucide-react';
import type {WorkshopQuery} from '@/server/paths/service';
// The path workshop's search and filters, kept in the address like the Lesson Studio's: Back works and
// a filtered view can be shared. Typing waits a moment before searching; every other change applies straight away.
// showMade: only administrators see parents' paths, so only they get the "Made by" choice.
export function WorkshopFilters({query,subjects,showMade}:{query:WorkshopQuery;subjects:{id:string;name:string}[];showMade:boolean}){
  const router=useRouter(),path=usePathname(),[pending,start]=useTransition(),[text,setText]=useState(query.q),typed=useRef(query.q);
  function go(changes:Record<string,string|null>){
    const params=new URLSearchParams();
    const next={q:query.q,state:query.state==='all'?'':query.state,subject:query.subject,age:query.age?String(query.age):'',size:query.size,needs:query.needs,made:query.made,sort:query.sort==='recent'?'':query.sort,...changes};
    for(const [key,value] of Object.entries(next))if(value)params.set(key,value);
    start(()=>router.replace(params.size?`${path}?${params}`:path,{scroll:false}));
  }
  useEffect(()=>{if(query.q!==typed.current){typed.current=query.q;setText(query.q);}},[query.q]);
  useEffect(()=>{if(text.trim()===typed.current)return;const timer=setTimeout(()=>{typed.current=text.trim();go({q:text.trim()});},300);return()=>clearTimeout(timer);});
  const filtered=!!(query.q||query.subject||query.age||query.size||query.needs||query.made);
  return <div className="studio-filters" aria-busy={pending}>
    <div className="studio-search"><Search size={19} aria-hidden="true"/><label className="sr-only" htmlFor="workshop-q">Search learning paths</label>
      <input id="workshop-q" type="search" value={text} placeholder="Search by title, summary, goal, tag or subject" autoComplete="off" maxLength={100} onChange={event=>setText(event.target.value)}/>
      {text&&<button type="button" className="studio-search-clear" aria-label="Clear the search" onClick={()=>{setText('');typed.current='';go({q:null});}}><X size={17}/></button>}</div>
    <div className="studio-filter-row">
      <Select id="workshop-subject" label="Subject" value={query.subject??''} onChange={value=>go({subject:value})}><option value="">All subjects</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</Select>
      <Select id="workshop-age" label="For age" value={query.age?String(query.age):''} onChange={value=>go({age:value})}><option value="">Any age</option>{Array.from({length:11},(_,i)=><option key={i} value={i+3}>{i+3} years</option>)}</Select>
      <Select id="workshop-size" label="Length" value={query.size??''} onChange={value=>go({size:value})}><option value="">Any length</option><option value="small">1–5 lessons</option><option value="medium">6–10 lessons</option><option value="large">11 or more lessons</option></Select>
      <Select id="workshop-needs" label="Lessons" value={query.needs??''} onChange={value=>go({needs:value})}><option value="">Any</option><option value="planned">Has lessons still to make</option><option value="broken">Has a lesson no longer published</option></Select>
      {showMade&&<Select id="workshop-made" label="Made by" value={query.made??''} onChange={value=>go({made:value})}><option value="">Anyone</option><option value="entrello">Entrello</option><option value="parent">A parent</option></Select>}
      <Select id="workshop-sort" label="Sort" value={query.sort} onChange={value=>go({sort:value==='recent'?null:value})}><option value="recent">{query.q?'Best match':'Recently changed'}</option><option value="oldest">Oldest change first</option><option value="title">Title A–Z</option></Select>
    </div>
    {filtered&&<button type="button" className="text-link studio-clear" onClick={()=>{setText('');typed.current='';go({q:null,subject:null,age:null,size:null,needs:null,made:null});}}>Clear search and filters</button>}
  </div>;
}
function Select({id,label,value,onChange,children}:{id:string;label:string;value:string;onChange:(value:string)=>void;children:React.ReactNode}){
  return <div className="studio-filter"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={event=>onChange(event.target.value)}>{children}</select></div>;
}
