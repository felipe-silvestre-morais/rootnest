'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {Heart} from 'lucide-react';
import styles from './blog.module.css';

type HeartState={hearts:number;hearted:boolean};
const EVENT='entrello:blog-heart';
const countText=(hearts:number)=>`${hearts} ${hearts===1?'heart':'hearts'}`;
// A heart for a blog post. Every heart button for the same post on the page stays in step.
export function HeartButton({postId,initial,signedIn,returnTo,label}:{postId:string;initial:HeartState;signedIn:boolean;returnTo:string;label?:string}){
  const [state,setState]=useState(initial),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
  useEffect(()=>{
    const follow=(event:Event)=>{const detail=(event as CustomEvent<HeartState&{postId:string}>).detail;if(detail.postId===postId)setState({hearts:detail.hearts,hearted:detail.hearted});};
    addEventListener(EVENT,follow);return()=>removeEventListener(EVENT,follow);
  },[postId]);
  const share=(next:HeartState)=>{setState(next);dispatchEvent(new CustomEvent(EVENT,{detail:{postId,...next}}));};
  const content=<><Heart size={18} aria-hidden="true" className={styles.heartIcon}/>{label&&<span>{label}</span>}<span className={styles.heartCount} aria-hidden="true">{state.hearts}</span></>;
  if(!signedIn)return <Link className={styles.heart} href={`/sign-in?next=${encodeURIComponent(returnTo)}`} aria-label={`Sign in to give this post a heart. It has ${countText(state.hearts)}.`}>{content}</Link>;
  async function toggle(){
    const before=state,next={hearted:!state.hearted,hearts:Math.max(0,state.hearts+(state.hearted?-1:1))};
    share(next);setBusy(true);setProblem('');
    try{
      const response=await fetch(`/api/blog/${postId}/heart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hearted:next.hearted})});
      const data=await response.json();
      if(!response.ok)throw new Error(data?.message||'Your heart did not save.');
      share({hearted:data.hearted,hearts:data.hearts});
    }catch(error){share(before);setProblem(error instanceof Error?error.message:'Your heart did not save.');}
    finally{setBusy(false);}
  }
  return <span className={styles.heartWrap}>
    <button type="button" className={styles.heart} aria-pressed={state.hearted} disabled={busy} onClick={()=>void toggle()}
      aria-label={`${state.hearted?'You gave this post a heart':'Give this post a heart'}. It has ${countText(state.hearts)}.`}>{content}</button>
    {problem&&<span className={styles.heartProblem} role="status">{problem}</span>}
  </span>;
}
