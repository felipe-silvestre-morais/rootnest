/* eslint-disable @next/next/no-img-element -- Authenticated short-lived media is served without the public image optimiser. */
'use client';
import {useEffect,useState} from 'react';
// A fresh link to an image at full size, for the page viewer.
export async function assetUrl(id:string){const response=await fetch(`/api/media/${id}/url?variant=original`);if(!response.ok)throw new Error('This image is not available.');return (await response.json()).url as string;}
export function AssetImage({id,alt,fullSize=false}:{id:string;alt:string;fullSize?:boolean}){
  const [url,setUrl]=useState(''),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{let active=true;let timer:ReturnType<typeof setTimeout>;
    async function load(){try{const response=await fetch(`/api/media/${id}/url${fullSize?'?variant=original':''}`);if(!response.ok)throw new Error();const data=await response.json();if(active){setUrl(data.url);setFailed(false);timer=setTimeout(()=>{void load();},50000);}}catch{if(active)setFailed(true);}}
    void load();return()=>{active=false;clearTimeout(timer);};
  },[id,retry,fullSize]);
  if(failed)return <div className="image-recovery"><p>Image unavailable.</p><button type="button" className="text-link" onClick={()=>setRetry(retry+1)}>Retry image</button></div>;
  return url?<img src={url} alt={alt} onError={()=>setFailed(true)}/>:<p className="field-help">Loading page…</p>;
}
