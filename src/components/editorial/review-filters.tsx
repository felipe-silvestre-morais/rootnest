'use client';
import {useEffect,useRef,useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {Search,X} from 'lucide-react';
import {decisionActions,filtered,reviewHref,type ReviewQuery} from '@/features/editorial/review-query';
import {actionLabels} from './history';
// Same behaviour as the Lesson Studio filters: typing waits a moment, every other change applies straight away.
export function ReviewFilters({query,subjects}:{query:ReviewQuery;subjects:{id:string;name:string}[]}){
  const router=useRouter(),[pending,start]=useTransition(),[text,setText]=useState(query.q),typed=useRef(query.q);
  const decisions=query.view==='decisions';
  function go(changes:Parameters<typeof reviewHref>[1]){start(()=>router.replace(reviewHref(query,changes),{scroll:false}));}
  // Back and forward change the address without typing; keep the box in step.
  useEffect(()=>{if(query.q!==typed.current){typed.current=query.q;setText(query.q);}},[query.q]);
  useEffect(()=>{if(text.trim()===typed.current)return;const timer=setTimeout(()=>{typed.current=text.trim();go({q:text.trim()});},300);return()=>clearTimeout(timer);});
  return <div className="studio-filters review-filters" aria-busy={pending}>
    <div className="studio-search"><Search size={19} aria-hidden="true"/><label className="sr-only" htmlFor="review-q">{decisions?'Search decisions':'Search lessons'}</label>
      <input id="review-q" type="search" value={text} placeholder={decisions?'Search by lesson title':'Search by title, tag, topic or subject'} autoComplete="off" maxLength={100} onChange={event=>setText(event.target.value)}/>
      {text&&<button type="button" className="studio-search-clear" aria-label="Clear the search" onClick={()=>{setText('');typed.current='';go({q:null});}}><X size={17}/></button>}</div>
    <div className="studio-filter-row">
      {decisions?<>
        <Select id="review-action" label="Decision" value={query.action??''} onChange={value=>go({action:value})}><option value="">Any decision</option>{decisionActions.map(action=><option key={action} value={action}>{actionLabels[action]}</option>)}</Select>
        <Select id="review-by" label="Decided by" value={query.mine?'me':''} onChange={value=>go({by:value})}><option value="">Anyone</option><option value="me">Me</option></Select>
      </>:<>
        <Select id="review-subject" label="Subject" value={query.subject??''} onChange={value=>go({subject:value})}><option value="">All subjects</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</Select>
        <Select id="review-age" label="For age" value={query.age?String(query.age):''} onChange={value=>go({age:value})}><option value="">Any age</option>{Array.from({length:11},(_,i)=><option key={i} value={i+3}>{i+3} years</option>)}</Select>
        <Select id="review-made" label="Made by" value={query.made??''} onChange={value=>go({made:value})}><option value="">Anyone</option><option value="team">The Rootnest team</option><option value="ai">AI</option><option value="parent">A parent</option></Select>
        <Select id="review-sort" label="Sort" value={query.sort} onChange={value=>go({sort:value})}><option value="oldest">{query.view==='waiting'?'Waiting longest':'Oldest first'}</option><option value="newest">Newest first</option></Select>
      </>}
    </div>
    {filtered(query)&&<button type="button" className="text-link studio-clear" onClick={()=>{setText('');typed.current='';go({q:null,subject:null,age:null,made:null,action:null,by:null});}}>Clear search and filters</button>}
  </div>;
}
function Select({id,label,value,onChange,children}:{id:string;label:string;value:string;onChange:(value:string)=>void;children:React.ReactNode}){
  return <div className="studio-filter"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={event=>onChange(event.target.value)}>{children}</select></div>;
}
