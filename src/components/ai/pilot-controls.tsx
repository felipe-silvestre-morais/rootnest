'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Pause,Play,RotateCcw} from 'lucide-react';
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

// One editable prompt on the Prompts tab. sent shows the whole prompt as it goes to the model, with the editable parts as placeholders.
// Earlier requests keep the text they used. Leaving with unsaved changes asks first.
export function PromptTemplateEditor({kind,title,help,fields,initial,fallback,sent}:{kind:string;title:string;help:string;fields:Record<string,string>;initial:string;fallback:string;sent:{label:string;text:string}[]}){
  const router=useRouter(),[template,setTemplate]=useState(initial),[saved,setSaved]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
  const dirty=template!==saved,id=`prompt-${kind}`;
  useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();};
    const click=(e:MouseEvent)=>{const a=(e.target as Element).closest('a[href]');if(!(a instanceof HTMLAnchorElement)||a.target==='_blank'||a.hasAttribute('download'))return;const next=new URL(a.href,window.location.href);if(next.origin!==window.location.origin||next.href===window.location.href)return;e.preventDefault();e.stopPropagation();
      void confirmAction({title:'Leave without saving?',message:`Your changes to the ${title.toLowerCase()} are not saved yet.`,confirmLabel:'Leave without saving',cancelLabel:'Keep editing',danger:true}).then(leave=>{if(leave)router.push(next.pathname+next.search+next.hash,{scroll:false});});};
    window.addEventListener('beforeunload',warn);document.addEventListener('click',click,true);return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',click,true);};},[dirty,title,router]);
  async function save(value:string|null){setBusy(true);setError('');setStatus('');
    try{await send('/api/admin/ai/control','POST',{prompt:kind,text:value});const next=value===null?fallback:value.trim();setTemplate(next);setSaved(next);setStatus(value===null?'Back to Rootnest’s default. New AI requests will use it.':'Saved. New AI requests will use it.');router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'Could not save this prompt.');}finally{setBusy(false);}}
  // Resetting is easy to do by mistake and hard to notice, so it asks first.
  async function reset(){if(!(await confirmAction({title:`Reset the ${title.toLowerCase()}?`,message:'Your changes are replaced by Rootnest’s default for every new AI request.',confirmLabel:'Reset to default',danger:true})))return;await save(null);}
  return <section className="studio-section ai-prompt" aria-labelledby={`${id}-title`}><div className="ai-status-heading"><h2 id={`${id}-title`}>{title}</h2>{saved!==fallback&&<span className="ai-prompt-edited">Edited</span>}</div><p className="studio-help">{help}</p>
    <div className="form-field"><label htmlFor={`${id}-text`}>Text you can edit</label><textarea id={`${id}-text`} value={template} rows={14} maxLength={4000} disabled={busy} onChange={event=>{setTemplate(event.target.value);setStatus('');}}/><p className="field-help">{template.length} of 4,000 characters{dirty?' · Not saved':''}</p></div>
    {Object.keys(fields).length>0&&<ul className="prompt-fields" aria-label="Fields you can use">{Object.entries(fields).map(([key,label])=><li key={key}><code>{`{${key}}`}</code> {label}</li>)}</ul>}
    {error&&<p className="form-error" role="alert">{error}</p>}{status&&<p className="form-notice" role="status">{status}</p>}
    <div className="button-row"><Button type="button" disabled={busy||!dirty} onClick={()=>save(template)}>Save</Button>{dirty&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>{setTemplate(saved);setStatus('');}}>Undo changes</Button>}<Button type="button" variant="secondary" disabled={busy||saved===fallback} onClick={reset}>Reset to default</Button></div>
    <details className="ai-prompt-sent"><summary>The whole prompt, as sent</summary><p className="field-help">Editable parts appear in [square brackets]. Everything else is added by Rootnest and can’t be changed here.</p>{sent.map(part=><div key={part.label}><h3>{part.label}</h3><pre>{part.text}</pre></div>)}</details></section>;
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
