'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Copy} from 'lucide-react';
import {authClient} from '@/lib/auth-client';

// Makes a private, attributed copy in My paths. The published original never changes.
export function AdaptButton({revisionId}:{revisionId:string}){
  const {data:session}=authClient.useSession(),router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  if(!session)return <Link className="button button-secondary" href="/sign-in?next=/my-paths"><Copy size={16} aria-hidden="true"/>Sign in to adapt</Link>;
  async function adapt(){setBusy(true);setError('');try{const response=await fetch('/api/my-paths',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fromRevisionId:revisionId})});const data=await response.json();if(!response.ok)throw new Error(data.message);router.push(`/my-paths/${data.pathId}?adapted=1`);}
    catch(error){setError(error instanceof Error?error.message:'Could not make your copy. Please try again.');setBusy(false);}}
  return <div className="save-control"><button type="button" className="button button-secondary" disabled={busy} onClick={adapt}><Copy size={16} aria-hidden="true"/>{busy?'Making your copy…':'Adapt this path'}</button>{error&&<p role="alert" className="form-error">{error}</p>}</div>;
}
