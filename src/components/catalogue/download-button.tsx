'use client';
import {useState} from 'react';
import {Download,Loader2,RotateCcw} from 'lucide-react';

// Fetches the file so parents see progress and a plain retry when preparation fails; the link still works without JavaScript.
export function DownloadButton({href,label,filename,primary=false}:{href:string;label:string;filename:string;primary?:boolean}){
  const [state,setState]=useState<'idle'|'busy'|'done'|'error'>('idle'),[message,setMessage]=useState('');
  async function download(event:React.MouseEvent<HTMLAnchorElement>){
    if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
    event.preventDefault();setState('busy');setMessage('');
    try{
      const response=await fetch(href);
      if(!response.ok){let text='We could not prepare this file.';try{text=(await response.json()).message??text;}catch{}throw new Error(text);}
      const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');
      link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);setState('done');
    }catch(error){setState('error');setMessage(error instanceof Error?error.message:'We could not prepare this file.');}
  }
  return <div className="download-item">
    <a className={`button ${primary?'button-primary':'button-secondary'}`} href={href} download={filename} onClick={download} aria-busy={state==='busy'}>
      {state==='busy'?<Loader2 className="spin" size={17} aria-hidden="true"/>:<Download size={17} aria-hidden="true"/>}{state==='busy'?'Preparing…':label}</a>
    <span className="download-status" role="status">{state==='done'?`${label} downloaded. Check your downloads.`:''}</span>
    {state==='error'&&<p className="form-error" role="alert">{message} <button type="button" className="text-link" onClick={()=>setState('idle')}><RotateCcw size={14} aria-hidden="true"/>Try again</button></p>}
  </div>;
}
