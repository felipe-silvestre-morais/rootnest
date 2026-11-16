'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui/button';
import {occasionIds,occasions,type Occasion} from '@/features/occasions/registry';
import {OccasionPreview} from './occasion-decor';

const choices:{id:Occasion;label:string;description:string}[]=[
  {id:'none',label:'No theme',description:'Entrello as it always looks. No decorations.'},
  ...occasionIds.map(id=>({id,label:occasions[id].label,description:occasions[id].description}))
];
const labelOf=(id:Occasion)=>choices.find(choice=>choice.id===id)?.label??'No theme';

// Administrators pick the theme every family sees, or turn it off. Colours and layout never change.
export function OccasionAdmin({current}:{current:Occasion}){
  const router=useRouter(),[saved,setSaved]=useState(current),[choice,setChoice]=useState(current),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  async function save(){
    setBusy(true);setMessage('');setError('');
    try{
      const response=await fetch('/api/admin/occasion',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({occasion:choice})}),data=await response.json();
      if(!response.ok)throw new Error(data.message);
      setSaved(data.occasion);
      setMessage(data.occasion==='none'?'The theme is off. Families see the usual Entrello within about a minute.':`${labelOf(data.occasion)} is on. Families see it within about a minute.`);
      router.refresh();
    }catch(problem){setError(problem instanceof Error&&problem.message?problem.message:'That did not save. Please try again.');}
    finally{setBusy(false);}
  }
  return <section className="studio-section" aria-labelledby="occasion-choice-title">
    <h2 id="occasion-choice-title">Site theme</h2>
    <p className="studio-help">Now showing: <strong>{labelOf(saved)}</strong>. A theme adds small pictures and gentle motion to every family page. The admin area, printed pages and lesson PDFs never change.</p>
    <fieldset className="occasion-choices" disabled={busy}><legend className="sr-only">Choose the site theme</legend>
      {choices.map(item=><label key={item.id} className="occasion-option"><input type="radio" name="occasion" value={item.id} checked={choice===item.id} onChange={()=>setChoice(item.id)}/>
        <span><span className="occasion-option-art" aria-hidden="true"><OccasionPreview occasion={item.id}/></span><strong>{item.label}</strong><span>{item.description}</span></span></label>)}
    </fieldset>
    <div className="button-row occasion-actions">
      <Button type="button" onClick={save} disabled={busy||choice===saved}>{busy?'Saving…':choice==='none'?'Turn the theme off':`Show ${labelOf(choice)}`}</Button>
      {choice!=='none'&&<a className="text-link" href={`/explore?occasion=${choice}`} target="_blank" rel="noopener">Preview on Explore (only you)</a>}
    </div>
    {error&&<p role="alert" className="form-error">{error}</p>}
    <p role="status" className={message?'form-notice':'sr-only'}>{message}</p>
  </section>;
}
