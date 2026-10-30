'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Bookmark,BookmarkCheck} from 'lucide-react';
import {useLibrary} from './library-provider';
import type {ResourceKind} from '@/server/library/service';
export function SaveButton({kind,id,revisionId,label}:{kind:ResourceKind;id:string;revisionId:string;label?:string}){
  const library=useLibrary(),router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const saved=library.items.find(item=>item.kind===kind&&item.id===id),same=saved?.revisionId===revisionId;
  async function save(){setBusy(true);setError('');try{const response=await fetch('/api/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id:revisionId})});const data=await response.json();if(!response.ok)throw new Error(data.message);await library.reload();setMessage('Saved to My Library.');router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not save. Please try again.');}finally{setBusy(false);}}
  if(!library.authenticated)return <Link className="button button-secondary library-save" href="/sign-in?next=/library"><Bookmark size={16} aria-hidden="true"/>Sign in to save</Link>;
  return <div className="save-control"><button type="button" className="button button-secondary library-save" disabled={busy||same} aria-pressed={same} onClick={save}>{same?<BookmarkCheck size={16} aria-hidden="true"/>:<Bookmark size={16} aria-hidden="true"/>}{busy?'Saving…':same?'Saved to My Library':label??(saved?'Save this version':kind==='path'?'Save path':'Save lesson')}</button>{message&&<p role="status" className="field-help">{message}</p>}{error&&<p role="alert" className="form-error">{error}</p>}</div>;
}
