'use client';
import {PremiumBadge} from '@/components/premium/premium-badge';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {BookOpen,Loader2,Plus,Search,X} from 'lucide-react';
import {lessonTypes} from '@/features/authoring/document';
import {difficulties} from '@/features/paths/document';
import type {PathLessonResult} from '@/server/paths/service';
import {Button} from '../ui/button';
type Props={subjects:{id:string;name:string}[];topics:{id:string;title:string;subjectId:string}[];ageMin:number;ageMax:number;chosen:Set<string>;room:number;onAdd:(lesson:PathLessonResult)=>void};
type Filters={q:string;subject:string;topic:string;type:string;difficulty:string;fits:boolean};
const empty:Filters={q:'',subject:'',topic:'',type:'',difficulty:'',fits:true};
const typeName=(type:string)=>lessonTypes[type as keyof typeof lessonTypes]??type;
const date=(value:string|null)=>value?new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';
// Add existing lessons: searches published lessons, newest first, and adds them to the path one by one.
// The dialog sits outside the path form, so Enter in the search box never submits the path.
export function AddLessonsDialog(props:Props){
  const ref=useRef<HTMLDialogElement>(null),[open,setOpen]=useState(false);
  useEffect(()=>{const dialog=ref.current;if(open&&dialog&&!dialog.open)dialog.showModal();},[open]);
  return <>
    <Button type="button" variant="secondary" disabled={props.room<=0} onClick={()=>setOpen(true)}><BookOpen size={16} aria-hidden="true"/>Add existing lessons</Button>
    {open&&createPortal(<dialog ref={ref} className="plan-dialog path-lessons-dialog" aria-labelledby="add-lessons-title" onClose={()=>setOpen(false)} onClick={event=>{if(event.target===ref.current)ref.current.close();}}>
      <LessonSearch {...props} close={()=>ref.current?.close()}/></dialog>,document.body)}
  </>;
}
function LessonSearch({subjects,topics,ageMin,ageMax,chosen,room,onAdd,close}:Props&{close:()=>void}){
  const [filters,setFilters]=useState(empty),[items,setItems]=useState<PathLessonResult[]>([]),[total,setTotal]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const shownTopics=topics.filter(topic=>!filters.subject||topic.subjectId===filters.subject),filtering=JSON.stringify(filters)!==JSON.stringify(empty);
  const params=(offset:number)=>{const query=new URLSearchParams({offset:String(offset)});for(const key of ['q','subject','topic','type','difficulty'] as const)if(filters[key].trim())query.set(key,filters[key].trim());if(filters.fits){query.set('ageMin',String(ageMin));query.set('ageMax',String(ageMax));}return query;};
  async function load(offset:number,signal?:AbortSignal){
    setLoading(true);setError('');
    try{const response=await fetch(`/api/admin/paths/lessons?${params(offset)}`,{cache:'no-store',signal});const data=await response.json();if(!response.ok)throw new Error(data.message);
      setItems(current=>offset?[...current,...data.items]:data.items);setTotal(data.total);setMore(data.more);}
    catch(problem){if(signal?.aborted)return;setError(problem instanceof Error&&problem.message?problem.message:'Lessons could not be loaded. Try again.');}
    finally{if(!signal?.aborted)setLoading(false);}
  }
  // Typing waits a moment before searching; the other filters search straight away.
  useEffect(()=>{const controller=new AbortController(),timer=setTimeout(()=>load(0,controller.signal),filters.q?300:0);return()=>{clearTimeout(timer);controller.abort();};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[filters]);
  const set=(change:Partial<Filters>)=>setFilters(current=>({...current,...change}));
  const fits=(item:PathLessonResult)=>item.age_min<=ageMin&&item.age_max>=ageMax;
  function add(item:PathLessonResult){onAdd(item);setNotice(`Added “${item.title}”. Save the path to keep it.`);}
  return <div className="plan-dialog-body">
    <div className="plan-dialog-heading"><h2 id="add-lessons-title">Add existing lessons</h2><button type="button" className="plan-dialog-close" aria-label="Close" onClick={close}><X size={20}/></button></div>
    <p className="studio-help">Published lessons, newest first. Each one you add joins the end of the path, before the lessons still to make.</p>
    <form className="path-lessons-filters" role="search" onSubmit={event=>{event.preventDefault();event.stopPropagation();load(0);}}>
      <div className="form-field path-lessons-words"><label htmlFor="add-lessons-q">Search words</label><div className="path-lessons-input"><Search size={17} aria-hidden="true"/><input id="add-lessons-q" type="search" maxLength={100} placeholder="Title, summary, tag or topic" value={filters.q} onChange={e=>set({q:e.target.value})}/></div></div>
      <div className="form-field"><label htmlFor="add-lessons-subject">Subject</label><select id="add-lessons-subject" value={filters.subject} onChange={e=>set({subject:e.target.value,topic:''})}><option value="">All subjects</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></div>
      <div className="form-field"><label htmlFor="add-lessons-topic">Topic</label><select id="add-lessons-topic" value={filters.topic} onChange={e=>set({topic:e.target.value})}><option value="">All topics</option>{shownTopics.map(topic=><option key={topic.id} value={topic.id}>{topic.title}</option>)}</select></div>
      <div className="form-field"><label htmlFor="add-lessons-type">Lesson type</label><select id="add-lessons-type" value={filters.type} onChange={e=>set({type:e.target.value})}><option value="">Any type</option>{Object.entries(lessonTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
      <div className="form-field"><label htmlFor="add-lessons-difficulty">Difficulty</label><select id="add-lessons-difficulty" value={filters.difficulty} onChange={e=>set({difficulty:e.target.value})}><option value="">Any difficulty</option>{difficulties.map(value=><option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}</select></div>
      <label className="path-lessons-fits"><input type="checkbox" checked={filters.fits} onChange={e=>set({fits:e.target.checked})}/>Only lessons for ages {ageMin}–{ageMax}, this path&apos;s ages</label>
      {filtering&&<button type="button" className="text-link" onClick={()=>setFilters(empty)}>Clear filters</button>}
    </form>
    <p className="path-lessons-count" aria-live="polite">{loading&&!items.length?'Searching…':`${total} ${total===1?'lesson':'lessons'}`}{room<=0?' · The path is full: it has 30 lessons.':''}</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {notice&&<p role="status" className="form-notice">{notice}</p>}
    {!loading&&!error&&!items.length&&<p className="form-notice">{filtering?'No published lessons match. Try fewer words or clear a filter.':'No lessons are published yet.'}</p>}
    {items.length>0&&<ul className="path-lessons-results">{items.map(item=>{const added=chosen.has(item.lesson_id),ok=fits(item);
      return <li key={item.id}><div><strong>{item.title}</strong>{item.premium&&<> <PremiumBadge/></>}<p>{item.subject} · {item.topic} · Ages {item.age_min}–{item.age_max}</p><p>{typeName(item.activity_type)} · {item.difficulty[0].toUpperCase()+item.difficulty.slice(1)}{item.published_at?` · Published ${date(item.published_at)}`:''}</p>{!ok&&<p className="path-step-warning">It does not cover ages {ageMin}–{ageMax}. Change the path ages to add it.</p>}</div>
        <button type="button" className="button button-secondary" disabled={added||!ok||room<=0} aria-label={added?`${item.title} is in the path`:`Add ${item.title}`} onClick={()=>add(item)}>{added?'Added':<><Plus size={16} aria-hidden="true"/>Add</>}</button></li>;})}</ul>}
    {more&&<Button type="button" variant="secondary" disabled={loading} onClick={()=>load(items.length)}>{loading?<><Loader2 size={16} className="spin" aria-hidden="true"/>Loading…</>:'Show more lessons'}</Button>}
    <div className="button-row"><Button type="button" onClick={close}>Done</Button></div>
  </div>;
}
