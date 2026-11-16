'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import type {Creator} from '@/server/creators/service';
import {Button} from '../ui/button';
// Spec 20: an optional public creator name. Off by default; never the account name or email.
export function CreatorName({initial}:{initial:Creator|null}){
  const router=useRouter(),[name,setName]=useState(initial?.name??''),[visible,setVisible]=useState(initial?.public??false),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');setStatus('');
    try{const response=await fetch('/api/creator',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,public:visible})});const data=await response.json();if(!response.ok)throw new Error(data.message);setStatus(visible?'Saved. Your creator name is public.':'Saved. Your creator name is not shown to anyone yet.');router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'Could not save your creator name.');}finally{setBusy(false);}}
  async function remove(){setBusy(true);setError('');try{const response=await fetch('/api/creator',{method:'DELETE'});if(!response.ok)throw new Error((await response.json()).message);setName('');setVisible(false);setStatus('Creator name removed. Your contributions show “Made by a Entrello parent”.');router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not remove it.');}finally{setBusy(false);}}
  return <section className="settings-card" id="creator-name" aria-labelledby="creator-name-title"><h2 id="creator-name-title">Creator name</h2>
    <p>Optional. If you share lessons or learning paths, families can see this name and a page listing your published work. A pen name is fine. Without it, they show “Made by a Entrello parent”.</p>
    {initial?.hidden&&<p className="form-error" role="alert">A Entrello moderator hid your creator name: {initial.hidden} Choose a new name to show one again.</p>}
    <form className="account-form" onSubmit={save}><fieldset disabled={busy}><legend className="sr-only">Creator name</legend>
      <div className="form-field"><label htmlFor="creator-name-input">Name shown to families</label><input id="creator-name-input" required minLength={2} maxLength={40} value={name} autoComplete="off" onChange={event=>setName(event.target.value)}/><p className="field-help">2–40 characters. No links, contact details or names like “Entrello”.</p></div>
      <label className="checkbox-field"><input type="checkbox" checked={visible} onChange={event=>setVisible(event.target.checked)}/><span>Show this name with my published lessons and shared paths</span></label>
      {error&&<p role="alert" className="form-error">{error}</p>}{status&&<p role="status" className="form-notice">{status}</p>}
      <div className="button-row"><Button type="submit">Save creator name</Button>{initial&&<Button type="button" variant="secondary" onClick={remove}>Remove name</Button>}{initial?.public&&!initial.hidden&&<Link className="text-link" href={`/creators/${initial.slug}`}>See your creator page</Link>}</div>
    </fieldset></form></section>;
}
