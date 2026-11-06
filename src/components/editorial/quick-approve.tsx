'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check} from 'lucide-react';
import {aiChecklistItem,checklistItems} from '@/features/editorial/checklist';
import {chooseAction} from '../ui/confirm';

// Approve and publish straight from the review queue (admins). The dialog lists the whole quality checklist, which the
// admin confirms by approving; the server checks the version, renders the PDF and records the decision as usual.
export function QuickApprove({id,title,editVersion,ai,sources,isAuthor}:{id:string;title:string;editVersion:number;ai:boolean;sources:number;isAuthor:boolean}){
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
  const items=[...checklistItems,...(ai?[aiChecklistItem]:[])];
  async function approve(){
    const answer=await chooseAction({title:`Approve and publish “${title}”?`,message:`Families can see it straight away.${isAuthor?' You wrote this lesson, so it is recorded as a self-review.':''}`,
      detailsTitle:'By approving, you confirm:',details:[...items.map(item=>item.label),...(sources?[]:['No factual claims need a source'])],choices:[{value:'approve',label:'Approve and publish'}]});
    if(answer!=='approve')return;
    setBusy(true);setMessage('');setFailed(false);
    try{
      const checklist={...Object.fromEntries(items.map(item=>[item.key,true])),noSourcesNeeded:sources===0};
      const response=await fetch(`/api/editorial/${id}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'approve',checklist,publish:true,reason:'',editVersion})});
      if(!response.ok)throw new Error((await response.json().catch(()=>({}))).message??'That did not work. Please try again.');
      setMessage('Approved and published.');router.refresh();
    }catch(error){setFailed(true);setMessage(error instanceof Error?error.message:'That did not work. Please try again.');}finally{setBusy(false);}
  }
  return <div className="quick-approve">
    <button type="button" className="button button-primary quick-approve-button" disabled={busy} onClick={approve}><Check size={15} aria-hidden="true"/>{busy?'Approving…':'Approve'}<span className="sr-only">: {title}</span></button>
    {message&&<p className={failed?'form-error':'form-notice'} role={failed?'alert':'status'}>{message}</p>}
  </div>;
}
