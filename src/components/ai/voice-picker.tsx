'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui/button';
import {money} from './status';

export type VoiceOption={id:string;note:string;tag?:string};
// The voice that reads lessons aloud. Audio already made keeps its voice until it is generated again.
export function VoicePicker({voices,model,initial,fallback,lessonCost,fake,problem}:{voices:VoiceOption[];model:string;initial:string;fallback:string;lessonCost:number;fake:boolean;problem:string|null}){
  const router=useRouter(),[choice,setChoice]=useState(initial),[saved,setSaved]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
  async function save(value:string|null){setBusy(true);setError('');setStatus('');
    try{
      const response=await fetch('/api/admin/ai/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({voice:value})});
      if(!response.ok){let message='The voice could not be saved. Please try again.';try{message=(await response.json()).message??message;}catch{}throw new Error(message);}
      const next=value??fallback;setChoice(next);setSaved(next);setStatus(value?`Saved. New read-aloud audio uses ${next}.`:`Back to the deployment default, ${next}.`);router.refresh();
    }catch(problem){setError(problem instanceof Error?problem.message:'The voice could not be saved.');}finally{setBusy(false);}}
  return <form className="ai-models" onSubmit={event=>{event.preventDefault();void save(choice);}}>
    <fieldset className="ai-model-group"><legend>Read-aloud voice <span>Reads AI lessons aloud with {model}</span></legend>
      {voices.map(option=><label key={option.id} className="ai-model-option">
        <input type="radio" name="voice" value={option.id} checked={choice===option.id} disabled={busy} onChange={()=>{setChoice(option.id);setStatus('');}}/>
        <span><strong>{option.id[0].toUpperCase()+option.id.slice(1)}</strong>{option.tag&&<em>{option.tag}</em>}{option.id===fallback&&option.tag!=='Default'&&<em>Default</em>}<small>{option.note}</small></span></label>)}
      <p className="field-help">{fake?'Free with the test voice, which makes a short chime.':`About ${money(lessonCost)} for a three-minute lesson, whichever voice. It counts toward this month’s AI budget.`} Audio already made keeps its voice until it is generated again.</p>
    </fieldset>
    {problem&&<p className="form-notice">{problem}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}{status&&<p className="form-notice" role="status">{status}</p>}
    <div className="button-row"><Button type="submit" disabled={busy||choice===saved}>Save voice</Button>{choice!==saved&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>{setChoice(saved);setStatus('');}}>Undo changes</Button>}
      <Button type="button" variant="secondary" disabled={busy||saved===fallback} onClick={()=>save(null)}>Use deployment default</Button></div>
  </form>;
}
