'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui/button';
// Moderators only: hides a creator name with a reason the parent sees (Spec 20).
export function HideCreator({slug}:{slug:string}){
  const router=useRouter(),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function hide(){setBusy(true);setError('');try{const response=await fetch(`/api/admin/creators/${slug}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason})});if(!response.ok)throw new Error((await response.json()).message);router.push('/admin/moderation');}catch(error){setError(error instanceof Error?error.message:'Could not hide this name.');setBusy(false);}}
  return <section className="settings-card danger-zone" aria-labelledby="hide-creator"><h2 id="hide-creator">Moderation</h2><p>Hiding this name removes the creator page and shows contributions as “Made by a Rootnest parent”. The parent sees your reason and can choose a new name.</p>
    <div className="form-field"><label htmlFor="hide-reason">Reason</label><textarea id="hide-reason" rows={2} maxLength={1000} value={reason} onChange={event=>setReason(event.target.value)}/></div>
    {error&&<p role="alert" className="form-error">{error}</p>}<Button type="button" variant="secondary" disabled={busy||reason.trim().length<5} onClick={hide}>Hide this creator name</Button></section>;
}
