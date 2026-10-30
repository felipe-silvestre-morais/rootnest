'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Trash2} from 'lucide-react';
// Only a lesson Rootnest never published can be deleted by the parent (Spec 20).
export function DeleteContribution({revisionId,title}:{revisionId:string;title:string}){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function remove(){if(!window.confirm(`Delete “${title}” and all its revisions? This cannot be undone.`))return;setBusy(true);setError('');
    try{const response=await fetch(`/api/my-lessons/${revisionId}`,{method:'DELETE'});if(!response.ok)throw new Error((await response.json()).message);router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not delete this lesson.');setBusy(false);}}
  return <><button type="button" className="text-link danger-link" disabled={busy} onClick={remove}><Trash2 size={15} aria-hidden="true"/>Delete<span className="sr-only"> {title}</span></button>{error&&<p role="alert" className="form-error">{error}</p>}</>;
}
