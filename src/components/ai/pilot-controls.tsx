'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Pause,Play,RotateCcw} from 'lucide-react';
import {defaultDetailsTemplate,defaultPageTwoTemplate,defaultPathTemplate,defaultPromptTemplate,detailsFields,pageTwoFields,pathFields,promptFields} from '@/features/ai/input';
import {Button} from '../ui/button';
import {confirmAction} from '@/components/ui/confirm';

async function send(url:string,method:string,body?:unknown){
  const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok){let message='That did not work. Please try again.';try{message=(await response.json()).message??message;}catch{}throw new Error(message);}
  return response.status===204?null:response.json();
}

export function PilotControl({paused}:{paused:boolean}){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function toggle(){if(!paused&&!(await confirmAction({title:'Pause the AI pilot?',message:'Running requests stop before their next provider call.',confirmLabel:'Pause the pilot'})))return;setBusy(true);setError('');
    try{await send('/api/admin/ai/control','POST',{paused:!paused});router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'Could not change the pilot.');}finally{setBusy(false);}}
  return <div className="pilot-control">{error&&<span className="form-error" role="alert">{error}</span>}<Button type="button" variant="secondary" disabled={busy} onClick={toggle}>{paused?<><Play size={16} aria-hidden="true"/>Resume pilot</>:<><Pause size={16} aria-hidden="true"/>Pause pilot</>}</Button></div>;
}

const templates={
  image:{key:'promptTemplate',id:'prompt-template',title:'Page image prompt',fallback:defaultPromptTemplate,fields:promptFields,help:"Merged with what the creator enters, then sent to draw each page. Rootnest's safety rules are always added and can't be changed here."},
  pageTwo:{key:'pageTwoTemplate',id:'page-two-template',title:'Page 2 activity prompt',fallback:defaultPageTwoTemplate,fields:pageTwoFields,help:"Used instead of the page image prompt to draw page 2 of a two-page lesson: one activity that practises page 1. Rootnest's safety rules are always added and can't be changed here."},
  details:{key:'detailsTemplate',id:'details-template',title:'Lesson details prompt',fallback:defaultDetailsTemplate,fields:detailsFields,help:"Sent with the finished pages to write the title, summary, goals, guidance and answers. Rootnest's safety rules and the answer format are always added and can't be changed here."},
  path:{key:'pathTemplate',id:'path-template',title:'Learning path prompt',fallback:defaultPathTemplate,fields:pathFields,help:"Merged with what the creator enters to plan a learning path's lessons. Rootnest's safety rules and the answer format are always added and can't be changed here."}
} as const;
// The text merged with every new lesson request; earlier requests keep the text they used.
export function PromptTemplateEditor({initial,kind='image'}:{initial:string;kind?:keyof typeof templates}){
  const t=templates[kind],router=useRouter(),[template,setTemplate]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
  async function save(value:string|null){setBusy(true);setError('');setStatus('');
    try{await send('/api/admin/ai/control','POST',{[t.key]:value});setTemplate(value??t.fallback);setStatus(value===null?'Back to the default template.':`Template saved. New ${kind==='path'?'learning paths':'lessons'} will use it.`);router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'Could not save the template.');}finally{setBusy(false);}}
  return <section id={t.id} className="studio-section" aria-labelledby={`${t.id}-title`}><h2 id={`${t.id}-title`}>{t.title}</h2><p className="studio-help">{t.help}</p>
    <div className="form-field"><label htmlFor={`${t.id}-text`}>Template</label><textarea id={`${t.id}-text`} value={template} rows={kind==='image'?10:16} maxLength={4000} disabled={busy} onChange={event=>setTemplate(event.target.value)}/></div>
    <ul className="prompt-fields" aria-label="Fields you can use">{Object.entries(t.fields).map(([key,label])=><li key={key}><code>{`{${key}}`}</code> {label}</li>)}</ul>
    {error&&<p className="form-error" role="alert">{error}</p>}{status&&<p className="form-notice" role="status">{status}</p>}
    <div className="button-row"><Button type="button" disabled={busy} onClick={()=>save(template)}>Save template</Button><Button type="button" variant="secondary" disabled={busy} onClick={()=>save(null)}>Reset to default</Button></div></section>;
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
