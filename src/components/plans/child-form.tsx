'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {ShieldCheck} from 'lucide-react';
import {childColours,type ChildColour} from '@/features/plans/children';
import type {Child} from '@/server/plans/service';
import {Button} from '../ui/button';

const ages=Array.from({length:11},(_,i)=>i+3);
// Adds or edits a child. The first child needs the parent to confirm what is kept.
export function ChildForm({child,first=false,onDone}:{child?:Child;first?:boolean;onDone?:()=>void}){
  const router=useRouter(),prefix=child?`child-${child.id}`:'new-child';
  const [nickname,setNickname]=useState(child?.nickname??''),[age,setAge]=useState<number|null>(child?.age??null),[colour,setColour]=useState<ChildColour>(child?.colour??'blue'),[acknowledged,setAcknowledged]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event:React.FormEvent){event.preventDefault();if(age===null)return setError('Choose an age.');setBusy(true);setError('');try{
    const response=await fetch(child?`/api/children/${child.id}`:'/api/children',{method:child?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname,age,colour,acknowledged})});
    const data=await response.json();if(!response.ok)throw new Error(data.message);
    if(child){onDone?.();router.refresh();setBusy(false);}else router.push(`/plan/${data.id}?added=1`);
  }catch(error){setError(error instanceof Error?error.message:'Could not save. Please try again.');setBusy(false);}}
  return <form className="child-form" onSubmit={submit}><fieldset disabled={busy}><legend className="sr-only">{child?`Edit ${child.nickname}`:'Add a child'}</legend>
    {first&&<div className="child-privacy"><ShieldCheck size={22} aria-hidden="true"/><div><h3>What Rootnest keeps about your child</h3><ul><li>Only a nickname, a learning age and a card colour.</li><li>Only you can see them. Rootnest staff cannot.</li><li>Never shown publicly, sent to AI tools, or used in our counts.</li><li>Delete a child at any time; their plans go with them. Deleting your account deletes them all.</li></ul></div></div>}
    <div className="form-field"><label htmlFor={`${prefix}-nickname`}>Nickname</label><input id={`${prefix}-nickname`} required maxLength={40} autoComplete="off" value={nickname} onChange={e=>setNickname(e.target.value)} aria-describedby={`${prefix}-nickname-help`}/><p className="field-help" id={`${prefix}-nickname-help`}>A first name or nickname is plenty. No surname needed.</p></div>
    <fieldset className="child-age-choices"><legend>Learning age</legend><div className="child-age-grid">{ages.map(value=><label key={value} className="child-age-tile"><input type="radio" name={`${prefix}-age`} value={value} checked={age===value} onChange={()=>setAge(value)}/><span>{value}</span></label>)}</div><p className="field-help">The age you would like lessons for. Change it whenever you like.</p></fieldset>
    <fieldset className="child-colour-choices"><legend>Card colour</legend><div className="child-colour-grid">{(Object.keys(childColours) as ChildColour[]).map(key=><label key={key} className={`child-colour child-${key}`}><input type="radio" name={`${prefix}-colour`} value={key} checked={colour===key} onChange={()=>setColour(key)}/><span>{childColours[key]}</span></label>)}</div></fieldset>
    {first&&<label className="checkbox-field"><input type="checkbox" required checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/><span>I understand what Rootnest keeps and how to delete it.</span></label>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    <div className="button-row"><Button type="submit">{busy?'Saving…':child?'Save changes':'Add child'}</Button>{onDone&&<Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>}</div>
  </fieldset></form>;
}
export function ChildManager({items,enabled}:{items:Child[];enabled:boolean}){
  const router=useRouter(),[editing,setEditing]=useState(''),[adding,setAdding]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  async function remove(child:Child){if(!window.confirm(`Delete ${child.nickname}? Their plans and everything in them will be deleted too. Saved lessons and your paths stay.`))return;setError('');
    try{const response=await fetch(`/api/children/${child.id}`,{method:'DELETE'});if(!response.ok)throw new Error((await response.json()).message);setMessage(`${child.nickname} and their plans were deleted.`);router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not delete. Please try again.');}}
  return <>{message&&<p role="status" className="form-notice">{message}</p>}{error&&<p role="alert" className="form-error">{error}</p>}
    <ul className="child-list">{items.map(child=><li key={child.id} className={`child-card child-${child.colour}`}>{editing===child.id?<ChildForm child={child} onDone={()=>{setEditing('');setMessage(`${child.nickname} is updated.`);}}/>
      :<><span className="child-avatar" aria-hidden="true">{child.nickname.slice(0,1).toUpperCase()}</span><div><h2>{child.nickname}</h2><p>Learning age {child.age} · {child.entries} {child.entries===1?'item':'items'} in the active plan</p></div>
        <div className="library-item-actions"><button type="button" className="button button-secondary" onClick={()=>setEditing(child.id)}>Edit<span className="sr-only"> {child.nickname}</span></button><button type="button" className="text-link danger-link" onClick={()=>remove(child)}>Delete<span className="sr-only"> {child.nickname}</span></button></div></>}</li>)}</ul>
    {enabled&&items.length<8&&(adding?<section className="settings-card"><h2>Add a child</h2><ChildForm first={!items.length} onDone={()=>setAdding(false)}/></section>:<Button type="button" variant="secondary" onClick={()=>setAdding(true)}>Add another child</Button>)}
    {items.length>=8&&<p className="field-help">You can add up to 8 children.</p>}
  </>;
}
