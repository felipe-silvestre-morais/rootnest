'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Pause,Play,RotateCcw,Send} from 'lucide-react';
import {activityStyles} from '@/features/ai/input';
import {Button} from '../ui/button';

type Topic={id:string;title:string;subject:string};
async function send(url:string,method:string,body?:unknown){
  const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok){let message='That did not work. Please try again.';try{message=(await response.json()).message??message;}catch{}throw new Error(message);}
  return response.status===204?null:response.json();
}

export function AiRequestForm({topics,unavailable}:{topics:Topic[];unavailable:string|null}){
  const router=useRouter();
  const [form,setForm]=useState({topicId:topics[0]?.id??'',ageMin:6,ageMax:9,pageCount:1 as 1|2,goal:'',activityStyle:'explain-practise',notes:''}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const patch=(values:Partial<typeof form>)=>setForm({...form,...values});
  async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');
    try{const result=await send('/api/admin/ai','POST',form);router.push(`/admin/ai/${result.id}`);}catch(problem){setError(problem instanceof Error?problem.message:'The request was not queued.');setBusy(false);}
  }
  const ages=Array.from({length:11},(_,i)=>i+3);
  return <section className="studio-section" aria-labelledby="new-ai-lesson"><h2 id="new-ai-lesson">Ask for a lesson</h2><p className="studio-help">Describe the lesson, not the child. Never include names or personal details; they are refused.</p>
    {unavailable&&<p className="form-notice">{unavailable}</p>}{error&&<p className="form-error" role="alert">{error}</p>}
    <form onSubmit={submit}><fieldset disabled={busy||!!unavailable}><legend className="sr-only">AI lesson request</legend><div className="studio-fields">
      <div className="form-field studio-wide"><label htmlFor="ai-topic">Subject and topic</label><select id="ai-topic" value={form.topicId} required onChange={event=>patch({topicId:event.target.value})}>{topics.map(topic=><option key={topic.id} value={topic.id}>{topic.subject} · {topic.title}</option>)}</select></div>
      <div className="form-field"><label htmlFor="ai-age-min">Youngest age</label><select id="ai-age-min" value={form.ageMin} onChange={event=>{const ageMin=Number(event.target.value);patch({ageMin,ageMax:Math.max(ageMin,form.ageMax)});}}>{ages.map(age=><option key={age} value={age}>{age} years</option>)}</select></div>
      <div className="form-field"><label htmlFor="ai-age-max">Oldest age</label><select id="ai-age-max" value={form.ageMax} onChange={event=>{const ageMax=Number(event.target.value);patch({ageMax,ageMin:Math.min(ageMax,form.ageMin)});}}>{ages.map(age=><option key={age} value={age}>{age} years</option>)}</select></div>
      <fieldset className="form-field studio-wide ai-pages"><legend>Pages</legend><label><input type="radio" name="ai-pages" checked={form.pageCount===1} onChange={()=>patch({pageCount:1})}/>One page</label><label><input type="radio" name="ai-pages" checked={form.pageCount===2} onChange={()=>patch({pageCount:2})}/>Two pages (front and back)</label></fieldset>
      <div className="form-field studio-wide"><label htmlFor="ai-goal">What should the child learn?</label><textarea id="ai-goal" value={form.goal} required minLength={8} maxLength={300} rows={2} onChange={event=>patch({goal:event.target.value})} placeholder="For example, recognise the seven continents on a world map"/></div>
      <div className="form-field studio-wide"><label htmlFor="ai-style">Activity style</label><select id="ai-style" value={form.activityStyle} onChange={event=>patch({activityStyle:event.target.value})}>{Object.entries(activityStyles).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
      <div className="form-field studio-wide"><label htmlFor="ai-notes">Notes for the designer</label><textarea id="ai-notes" value={form.notes} maxLength={600} rows={2} onChange={event=>patch({notes:event.target.value})}/><p className="field-help">Optional. Materials to use or avoid, tone, or a theme.</p></div>
    </div><Button type="submit"><Send size={17} aria-hidden="true"/>{busy?'Queuing…':'Queue AI lesson'}</Button></fieldset></form>
  </section>;
}

export function PilotControl({paused}:{paused:boolean}){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function toggle(){if(!paused&&!window.confirm('Pause the AI pilot? Running requests stop before their next provider call.'))return;setBusy(true);setError('');
    try{await send('/api/admin/ai/control','POST',{paused:!paused});router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'Could not change the pilot.');}finally{setBusy(false);}}
  return <div className="pilot-control">{error&&<span className="form-error" role="alert">{error}</span>}<Button type="button" variant="secondary" disabled={busy} onClick={toggle}>{paused?<><Play size={16} aria-hidden="true"/>Resume pilot</>:<><Pause size={16} aria-hidden="true"/>Pause pilot</>}</Button></div>;
}

export function ResumeRequest({id}:{id:string}){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <>{error&&<p className="form-error" role="alert">{error}</p>}<Button type="button" variant="secondary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await send(`/api/admin/ai/${id}`,'POST');router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'Could not resume.');}finally{setBusy(false);}}}><RotateCcw size={16} aria-hidden="true"/>Resume from last checkpoint</Button></>;
}

// Keeps a queued or running request page current without a manual reload.
export function AutoRefresh({active}:{active:boolean}){
  const router=useRouter();
  useEffect(()=>{if(!active)return;const timer=setInterval(()=>router.refresh(),3000);return()=>clearInterval(timer);},[active,router]);
  return null;
}

export function EvaluationForm({id,initial}:{id:string;initial:{rating:number|null;usable:boolean|null;notes:string}}){
  const router=useRouter(),[rating,setRating]=useState(initial.rating??0),[usable,setUsable]=useState<boolean|null>(initial.usable),[notes,setNotes]=useState(initial.notes),[status,setStatus]=useState(''),[error,setError]=useState('');
  async function submit(event:React.FormEvent){event.preventDefault();setError('');setStatus('');
    try{await send(`/api/admin/ai/${id}`,'PUT',{rating,usable,notes});setStatus('Evaluation saved.');router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'Could not save.');}}
  return <form className="ai-evaluation" onSubmit={submit}><fieldset className="ai-rating"><legend>Overall quality</legend>{[1,2,3,4,5].map(value=><label key={value}><input type="radio" name="ai-rating" checked={rating===value} onChange={()=>setRating(value)}/>{value}</label>)}</fieldset>
    <fieldset className="ai-rating"><legend>Usable after light editing?</legend><label><input type="radio" name="ai-usable" checked={usable===true} onChange={()=>setUsable(true)}/>Yes</label><label><input type="radio" name="ai-usable" checked={usable===false} onChange={()=>setUsable(false)}/>No</label></fieldset>
    <div className="form-field"><label htmlFor="ai-evaluation-notes">Evaluation notes</label><textarea id="ai-evaluation-notes" rows={3} maxLength={2000} value={notes} onChange={event=>setNotes(event.target.value)}/></div>
    {error&&<p className="form-error" role="alert">{error}</p>}{status&&<p className="form-notice" role="status">{status}</p>}<Button type="submit" variant="secondary">Save evaluation</Button></form>;
}
