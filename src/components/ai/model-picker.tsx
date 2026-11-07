'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui/button';
import {compareCost} from '@/config/ai-models';
import {money} from './status';

export type TextOption={id:string;note:string;tag?:string;endsOn?:string;unavailable:string|null;cost:number};
export type ImageOption={id:string;note:string;tag?:string;endsOn?:string;unavailable:string|null;costs:Record<'low'|'medium'|'high',number>};
export type QualityOption={id:'low'|'medium'|'high';note:string};
type Choice={text:string;image:string;quality:'low'|'medium'|'high'};

const ends=(date?:string)=>date?` · Ends ${new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}`:'';

// The models new AI requests use. Costs are worst-case reservations: lesson details for text, one portrait page for images.
// Requests already made keep their models.
export function ModelPicker({text,image,qualities,initial,defaults,fake}:{text:TextOption[];image:ImageOption[];qualities:QualityOption[];initial:Choice;defaults:Choice;fake:boolean}){
  const router=useRouter(),[choice,setChoice]=useState(initial),[saved,setSaved]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
  const dirty=choice.text!==saved.text||choice.image!==saved.image||choice.quality!==saved.quality;
  const textBase=text.find(option=>option.tag==='Recommended')?.cost??text[0]?.cost??0;
  const imageBase=image.find(option=>option.tag==='Recommended')?.costs[choice.quality]??0,picked=image.find(option=>option.id===choice.image);
  const pick=(next:Partial<Choice>)=>{setChoice({...choice,...next});setStatus('');};
  async function save(value:Choice|null){setBusy(true);setError('');setStatus('');
    try{
      const response=await fetch('/api/admin/ai/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({models:value??{text:null,image:null,quality:null}})});
      if(!response.ok){let message='The models could not be saved. Please try again.';try{message=(await response.json()).message??message;}catch{}throw new Error(message);}
      const next=value??defaults;setChoice(next);setSaved(next);setStatus(value?'Saved. New AI requests will use these models.':'Back to the deployment defaults. New AI requests will use them.');router.refresh();
    }catch(problem){setError(problem instanceof Error?problem.message:'The models could not be saved.');}finally{setBusy(false);}}
  const cost=(value:number)=>fake?'Free with the fake provider':`Up to ${money(value)}`;
  return <form className="ai-models" onSubmit={event=>{event.preventDefault();void save(choice);}}>
    <fieldset className="ai-model-group"><legend>Text model <span>Plans paths, writes lesson details and reads uploaded pages</span></legend>
      {text.map(option=><label key={option.id} className="ai-model-option" aria-disabled={!!option.unavailable||undefined}>
        <input type="radio" name="text-model" value={option.id} checked={choice.text===option.id} disabled={busy||!!option.unavailable} onChange={()=>pick({text:option.id})}/>
        <span><strong>{option.id}</strong>{option.tag&&<em>{option.tag}</em>}<small>{option.unavailable??option.note}</small>
          <small className="ai-model-cost">{cost(option.cost)} per lesson details{fake?'':` · ${compareCost(option.cost,textBase)}`}{ends(option.endsOn)}</small></span></label>)}
    </fieldset>
    <fieldset className="ai-model-group"><legend>Image model <span>Draws lesson pages, page 2, redraws and path covers</span></legend>
      {image.map(option=><label key={option.id} className="ai-model-option" aria-disabled={!!option.unavailable||undefined}>
        <input type="radio" name="image-model" value={option.id} checked={choice.image===option.id} disabled={busy||!!option.unavailable} onChange={()=>pick({image:option.id})}/>
        <span><strong>{option.id}</strong>{option.tag&&<em>{option.tag}</em>}<small>{option.unavailable??option.note}</small>
          <small className="ai-model-cost">{cost(option.costs[choice.quality])} per page at {choice.quality} quality{fake?'':` · ${compareCost(option.costs[choice.quality],imageBase)}`}{ends(option.endsOn)}</small></span></label>)}
    </fieldset>
    <fieldset className="ai-model-group"><legend>Image quality <span>Each step up costs about four times more and takes longer</span></legend>
      {qualities.map(option=><label key={option.id} className="ai-model-option">
        <input type="radio" name="image-quality" value={option.id} checked={choice.quality===option.id} disabled={busy} onChange={()=>pick({quality:option.id})}/>
        <span><strong>{option.id[0].toUpperCase()+option.id.slice(1)}</strong>{option.id===defaults.quality&&<em>Default</em>}<small>{option.note}</small>
          {picked&&<small className="ai-model-cost">{cost(picked.costs[option.id])} per page with {picked.id}</small>}</span></label>)}
    </fieldset>
    {error&&<p className="form-error" role="alert">{error}</p>}{status&&<p className="form-notice" role="status">{status}</p>}
    <div className="button-row"><Button type="submit" disabled={busy||!dirty}>Save models</Button>{dirty&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>{setChoice(saved);setStatus('');}}>Undo changes</Button>}
      <Button type="button" variant="secondary" disabled={busy||(saved.text===defaults.text&&saved.image===defaults.image&&saved.quality===defaults.quality)} onClick={()=>save(null)}>Use deployment defaults</Button></div>
  </form>;
}
