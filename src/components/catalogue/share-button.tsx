'use client';
import {useState} from 'react';
import {Check,Share2} from 'lucide-react';
// Phones get the device's share sheet; elsewhere the link is copied, as desktop share dialogs vary widely.
export function ShareButton({path,title}:{path:string;title:string}){
  const [copied,setCopied]=useState(false),[failed,setFailed]=useState('');
  async function share(){
    const url=`${location.origin}${path}`;setCopied(false);setFailed('');
    if(navigator.share&&matchMedia('(pointer:coarse)').matches){
      try{await navigator.share({title,text:`Have a look at this lesson on Rootnest: ${title}`,url});return;}
      catch(error){if(error instanceof DOMException&&error.name==='AbortError')return;}
    }
    try{await navigator.clipboard.writeText(url);setCopied(true);setTimeout(()=>setCopied(false),2500);}catch{setFailed(url);}
  }
  return <div className="share-control"><button type="button" className="button button-share" onClick={share}>{copied?<Check size={17} aria-hidden="true"/>:<Share2 size={17} aria-hidden="true"/>}{copied?'Link copied':'Share this lesson'}</button>
    <p role="status" className={failed?'field-help':'sr-only'}>{failed?`Copy this link to share it: ${failed}`:copied?'Link copied. Paste it anywhere to share this lesson.':''}</p></div>;
}
