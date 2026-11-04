'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Sparkles} from 'lucide-react';
import type {LessonPage} from '@/features/authoring/document';
import {Button} from '../ui/button';
import {PageComposer,type StudioAsset} from './page-composer';
// A lesson from finished pages: the admin uploads one or two page images and the AI writes every field, then a private draft.
export function UploadLessonForm({unavailable}:{unavailable:string|null}){
  const router=useRouter();
  const [pages,setPages]=useState<LessonPage[]>([{assetId:'',alt:''}]),[assets,setAssets]=useState<StudioAsset[]>([]),[goal,setGoal]=useState(''),[working,setWorking]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const missing=pages.findIndex(page=>!page.assetId);
  async function submit(event:React.FormEvent){event.preventDefault();
    if(missing>=0){setError(`Upload page ${missing+1} first, or remove it.`);return;}
    setBusy(true);setError('');
    try{const response=await fetch('/api/admin/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'upload',assetIds:pages.map(page=>page.assetId),goal})});const result=await response.json();if(!response.ok)throw new Error(result.message);router.push(`/admin/lessons/creating/${result.id}`);}
    catch(problem){setError(problem instanceof Error?problem.message:'The lesson could not be started. Please try again.');setBusy(false);}
  }
  return <section className="studio-section ai-create" aria-labelledby="upload-create-title"><h2 id="upload-create-title">Upload your lesson pages</h2><p className="studio-help">AI reads the pages and fills in every lesson field: subject, topic, ages, description, learning goals, parent guidance, tags and answers. You check everything before it goes to review.</p>
    {unavailable&&<p className="form-notice">{unavailable}</p>}{error&&<p className="form-error" role="alert">{error}</p>}{notice&&!error&&<p className="form-notice" role="status">{notice}</p>}
    <form onSubmit={submit}><fieldset disabled={busy||!!unavailable}><legend className="sr-only">Lesson pages</legend>
      <PageComposer pages={pages} assets={assets} onChange={setPages} onAssets={setAssets} onNotice={setNotice} onError={setError} disabled={busy||!!unavailable} onWorking={setWorking} aiDescribes/>
      <div className="studio-fields"><div className="form-field studio-wide"><label htmlFor="upload-notes">Notes for the AI</label><textarea id="upload-notes" value={goal} maxLength={1200} rows={3} onChange={event=>setGoal(event.target.value)} placeholder="For example: This is for ages 7 to 9."/><p className="field-help">Optional. Anything the pages do not show. Describe the lesson, not the child.</p></div></div>
      <div className="ai-create-actions"><Button type="submit" disabled={working||missing>=0}><Sparkles size={17} aria-hidden="true"/>{busy?'Starting…':'Create lesson'}</Button></div></fieldset></form>
    <p className="ai-create-manual"><Link className="text-link" href="/admin/lessons/new">Create with AI</Link> <Link className="text-link" href="/admin/lessons/new?manual=1">Enter manually</Link></p>
  </section>;
}
