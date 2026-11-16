'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Lightbulb} from 'lucide-react';
import {Button} from '../ui/button';
// Parents suggest a subject; Entrello administrators decide.
export function SuggestSubjectForm(){
  const router=useRouter(),[name,setName]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');setStatus('');
    try{const response=await fetch('/api/subject-suggestions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,note})});const data=await response.json();if(!response.ok)throw new Error(data.message);
      setStatus(`Thank you! We will look at “${data.name}”.`);setName('');setNote('');router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'Could not send your suggestion. Please try again.');}finally{setBusy(false);}}
  return <form className="settings-card suggest-form" onSubmit={submit}><fieldset disabled={busy}><legend className="sr-only">Suggest a subject</legend>
    <h2><Lightbulb size={22} aria-hidden="true"/>Your idea</h2>
    <div className="form-field"><label htmlFor="suggest-name">Subject</label><input id="suggest-name" required minLength={2} maxLength={60} value={name} placeholder="For example, Cooking or Astronomy" onChange={event=>setName(event.target.value)}/></div>
    <div className="form-field"><label htmlFor="suggest-note">What would you love to see? <span className="optional">(optional)</span></label><textarea id="suggest-note" rows={3} maxLength={500} value={note} onChange={event=>setNote(event.target.value)}/><p className="field-help">Ages, topics or activities you have in mind. Please leave out names and contact details.</p></div>
    {error&&<p role="alert" className="form-error">{error}</p>}{status&&<p role="status" className="form-notice">{status}</p>}
    <Button type="submit">{busy?'Sending…':'Suggest this subject'}</Button></fieldset></form>;
}
