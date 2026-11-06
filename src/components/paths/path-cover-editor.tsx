/* eslint-disable @next/next/no-img-element -- Covers are served by the authorised cover route. */
'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {ImagePlus,Loader2,Sparkles,Trash2} from 'lucide-react';
import {Button} from '../ui/button';
import {confirmAction} from '@/components/ui/confirm';
import {pathCoverSrc} from '@/features/paths/cover';
type Cover={assetId:string|null;request:{id:string;status:string;outcome:string}|null};
const drawing=(cover:Cover)=>!!cover.request&&['queued','running'].includes(cover.request.status);
// A Rootnest path's cover: upload a picture, make one with AI, or remove it. Changes apply at once, even on a published path.
export function PathCoverEditor({revisionId,initial,canEdit}:{revisionId:string;initial:Cover;canEdit:boolean}){
  const router=useRouter(),file=useRef<HTMLInputElement>(null),[cover,setCover]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[asking,setAsking]=useState(false),[notes,setNotes]=useState('');
  const active=drawing(cover),failed=cover.request&&['failed','blocked','budget_stopped','paused'].includes(cover.request.status);
  // While a cover is being drawn, check on it every few seconds.
  useEffect(()=>{if(!active)return;const timer=setInterval(async()=>{try{const response=await fetch(`/api/admin/paths/${revisionId}`,{cache:'no-store'});if(!response.ok)return;const next=(await response.json()).cover as Cover;setCover(next);if(!drawing(next)&&next.request?.status==='ready_for_review'){setMessage('New cover ready. Families see it now if the path is published.');router.refresh();}}catch{}},4000);return()=>clearInterval(timer);},[active,revisionId,router]);
  async function upload(chosen:File){setBusy(true);setError('');setMessage('');
    try{const response=await fetch(`/api/admin/paths/${revisionId}/cover`,{method:'POST',headers:{'Content-Type':chosen.type,'X-File-Name':encodeURIComponent(chosen.name)},body:chosen});const data=await response.json();if(!response.ok)throw new Error(data.message);setCover({...cover,assetId:data.assetId});setMessage('Cover saved.');router.refresh();}
    catch(problem){setError(problem instanceof Error?problem.message:'Could not upload this picture.');}finally{setBusy(false);if(file.current)file.current.value='';}}
  async function generate(){if(cover.assetId&&!(await confirmAction({title:'Make a new cover with AI?',message:'It uses one picture from the AI budget and replaces the current cover when it is ready.',confirmLabel:'Make a new cover'})))return;setBusy(true);setError('');setMessage('');
    try{const response=await fetch(`/api/admin/paths/${revisionId}/cover/ai`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({notes})});const data=await response.json();if(!response.ok)throw new Error(data.message);setCover({...cover,request:{id:data.id,status:'queued',outcome:''}});setAsking(false);setNotes('');}
    catch(problem){setError(problem instanceof Error?problem.message:'Could not start a new cover.');}finally{setBusy(false);}}
  async function remove(){if(!(await confirmAction({title:'Remove the cover?',message:'Cards show the first lessons’ pages instead. The picture stays in the media library.',confirmLabel:'Remove cover',danger:true})))return;setBusy(true);setError('');setMessage('');
    try{const response=await fetch(`/api/admin/paths/${revisionId}/cover`,{method:'DELETE'});if(!response.ok)throw new Error((await response.json()).message);setCover({...cover,assetId:null});setMessage('Cover removed.');router.refresh();}
    catch(problem){setError(problem instanceof Error?problem.message:'Could not remove the cover.');}finally{setBusy(false);}}
  // The picture on the left; on the right, how a card crops it and what can be done with it.
  return <section className="studio-section path-cover-editor" aria-labelledby="path-cover-title"><h2 id="path-cover-title">Cover picture</h2>
    <div className="path-cover-layout"><div className="path-cover-frame">{cover.assetId?<img src={pathCoverSrc(revisionId,cover.assetId,'full')} alt="The path’s cover picture" width={1536} height={1024}/>:<p>No cover yet. Cards show the pages of the first lessons instead.</p>}
      {active&&<span className="path-cover-working" role="status"><Loader2 size={16} className="spin" aria-hidden="true"/>Drawing a new cover…</span>}</div>
    <div className="path-cover-side"><p className="field-help">It shows whole at the top of the path page, and cropped on the path’s card in Explore.</p>
      {cover.assetId&&<div className="path-cover-card-preview" aria-hidden="true"><img src={pathCoverSrc(revisionId,cover.assetId)} alt="" width={640} height={427}/><span>On a card</span></div>}
    {failed&&!active&&<p className="form-error">The new cover could not be made: {cover.request!.outcome||'it stopped early'}. <Link className="text-link" href={`/admin/ai/${cover.request!.id}`}>See what happened</Link></p>}
    {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="form-notice" role="status">{message}</p>}
    {canEdit&&<><input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event=>{const chosen=event.target.files?.[0];if(chosen)void upload(chosen);}}/>
      {asking?<div className="path-cover-ask"><div className="form-field"><label htmlFor="path-cover-notes">Anything the picture should show? (optional)</label><textarea id="path-cover-notes" rows={2} maxLength={600} value={notes} onChange={event=>setNotes(event.target.value)}/><p className="field-help">The AI draws from the path’s title, summary, goal and lessons. The picture never has words in it.</p></div>
        <div className="button-row"><Button type="button" disabled={busy} onClick={generate}><Sparkles size={16} aria-hidden="true"/>Draw the cover</Button><Button type="button" variant="secondary" disabled={busy} onClick={()=>setAsking(false)}>Cancel</Button></div></div>
      :<div className="button-row"><Button type="button" variant="secondary" disabled={busy||active} onClick={()=>file.current?.click()}><ImagePlus size={16} aria-hidden="true"/>{cover.assetId?'Upload a new picture':'Upload a picture'}</Button><Button type="button" variant="secondary" disabled={busy||active} onClick={()=>setAsking(true)}><Sparkles size={16} aria-hidden="true"/>{cover.assetId?'Make a new one with AI':'Make one with AI'}</Button>{cover.assetId&&<Button type="button" variant="secondary" disabled={busy||active} onClick={remove}><Trash2 size={16} aria-hidden="true"/>Remove</Button>}</div>}</>}
    </div></div>
  </section>;
}
