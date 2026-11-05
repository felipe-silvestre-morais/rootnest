'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Trash2} from 'lucide-react';
import {confirmAction} from '@/components/ui/confirm';
// Only a lesson Rootnest never published can be deleted: by the parent who made it (Spec 20), or by an administrator
// for Rootnest's own drafts (api="/api/admin/lessons"). after: where to go once deleted; otherwise the page refreshes.
// className: how the control looks, a red text link unless a toolbar gives it button styles.
export function DeleteContribution({revisionId,title,api='/api/my-lessons',after,label='Delete',className='text-link danger-link'}:{revisionId:string;title:string;api?:string;after?:string;label?:string;className?:string}){
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function remove(){if(!(await confirmAction({title:`Delete “${title||'Untitled lesson'}”?`,message:'This deletes the lesson and cannot be undone.',confirmLabel:'Delete lesson',danger:true})))return;setBusy(true);setError('');
    try{const response=await fetch(`${api}/${revisionId}`,{method:'DELETE'});if(!response.ok)throw new Error((await response.json()).message);if(after)router.push(after);else router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not delete this lesson.');setBusy(false);}}
  return <><button type="button" className={className} disabled={busy} onClick={remove}><Trash2 size={15} aria-hidden="true"/>{busy?'Deleting…':label}<span className="sr-only"> {title}</span></button>{error&&<p role="alert" className="form-error">{error}</p>}</>;
}
