'use client';
import Link from 'next/link';
import {useEffect,useId,useState} from 'react';
import {Flag,MessageCircleHeart,Star} from 'lucide-react';
import {useLibrary} from '@/components/library/library-provider';
import {Button} from '@/components/ui/button';
import {formatAverage,ratingsLabel,resourceReportCategories,reviewLimits,reviewReportCategories,starLabels,type ResourceKind} from '@/features/community/reviews';
import type {Community,RatingSummary} from '@/server/community/service';
import {Stars} from './stars';

const monthYear=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{month:'long',year:'numeric'});
async function send(url:string,method:string,body:object){
  const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||'That did not work. Please try again.');
  return data;
}

function Summary({summary}:{summary:RatingSummary}){
  if(!summary.total||summary.average==null)return <div className="rating-summary"><p className="rating-empty">No ratings yet. Tried it at home? Your stars help other parents.</p></div>;
  return <div className="rating-summary">
    <p className="rating-average"><strong>{formatAverage(summary.average)}</strong><span className="sr-only"> out of 5</span><Stars value={summary.average} size={22}/><span>{ratingsLabel(summary.total)}</span></p>
    <ul className="rating-bars" aria-label="How parents rated it">{[5,4,3,2,1].map(n=>{const count=summary.stars[n-1]??0;return <li key={n}><span>{n} star{n>1?'s':''}</span><span className="rating-bar" aria-hidden="true"><span style={{width:`${Math.round(count/summary.total*100)}%`}}/></span><span>{count}</span></li>;})}</ul>
  </div>;
}

export function ReportForm({target,id,revisionId,label,onDone}:{target:'lesson'|'path'|'review';id:string;revisionId?:string;label:string;onDone?:()=>void}){
  const library=useLibrary(),field=useId(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState(false);
  const categories:Record<string,string>=target==='review'?reviewReportCategories:resourceReportCategories;
  if(!library.authenticated)return <p className="field-help"><Link className="text-link" href="/sign-in">Sign in to report a problem</Link>. We check every report.</p>;
  if(sent)return <p className="form-notice" role="status">Thank you. A Entrello moderator will look at this soon.</p>;
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');const form=new FormData(event.currentTarget);
    try{await send('/api/reports','POST',{target,id,revisionId,category:form.get('category'),details:form.get('details')});setSent(true);onDone?.();}
    catch(problem){setError(problem instanceof Error?problem.message:'We could not send that. Please try again.');}finally{setBusy(false);}
  }
  return <form className="report-form" onSubmit={submit}>
    <fieldset><legend>{label}</legend>{Object.entries(categories).map(([value,text],index)=><label key={value} className="choice-row"><input type="radio" name="category" value={value} required defaultChecked={index===0}/>{text}</label>)}</fieldset>
    <div className="form-field"><label htmlFor={`${field}-details`}>What did you notice? <span className="optional">(needed for “Something else”)</span></label><textarea id={`${field}-details`} name="details" rows={3} maxLength={reviewLimits.details}/></div>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <Button type="submit" variant="secondary" disabled={busy}>{busy?'Sending…':'Send report'}</Button>
  </form>;
}

export function CommunitySection({kind,id,revisionId,title,initial}:{kind:ResourceKind;id:string;revisionId:string;title:string;initial:Community}){
  const library=useLibrary(),field=useId(),[data,setData]=useState(initial),[rating,setRating]=useState(0),[comment,setComment]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[reporting,setReporting]=useState<string|null>(null);
  const noun=kind==='lesson'?'lesson':'learning path';
  async function refresh(){const response=await fetch(`/api/reviews?kind=${kind}&id=${id}`,{cache:'no-store'});if(response.ok){const next:Community=await response.json();setData(next);setRating(next.mine?.rating??0);setComment(next.mine?.comment??'');}}
  // Signed-in parents see their own rating; the page itself renders anonymously.
  useEffect(()=>{if(!library.authenticated)return;let live=true;void fetch(`/api/reviews?kind=${kind}&id=${id}`,{cache:'no-store'}).then(async response=>{if(live&&response.ok){const next:Community=await response.json();setData(next);setRating(next.mine?.rating??0);setComment(next.mine?.comment??'');}}).catch(()=>{});return()=>{live=false;};},[library.authenticated,kind,id]);
  async function save(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(!rating){setError('Choose from one to five stars.');return;}
    setBusy(true);setError('');setMessage('');
    try{const result=await send('/api/reviews','POST',{kind,id,revisionId,rating,comment});await refresh();
      setMessage(result.state==='held'?'Thank you! Your stars count now. Your comment will appear after a quick check.':'Thank you! Your rating is saved.');}
    catch(problem){setError(problem instanceof Error?problem.message:'We could not save your rating. Please try again.');}finally{setBusy(false);}
  }
  async function remove(){
    setBusy(true);setError('');setMessage('');
    try{await send('/api/reviews','DELETE',{kind,id});await refresh();setRating(0);setComment('');setMessage('Your rating has been removed.');}
    catch(problem){setError(problem instanceof Error?problem.message:'We could not remove your rating. Please try again.');}finally{setBusy(false);}
  }
  const mine=data.mine;
  return <section className="community" aria-labelledby={`${field}-title`}>
    <h2 id={`${field}-title`}><MessageCircleHeart size={24} aria-hidden="true"/> What parents say</h2>
    <div className="community-grid">
      <div><Summary summary={data.summary}/>
        <div className="rating-form-card">{!library.authenticated?<><h3>Rate this {noun}</h3><p className="field-help">Ratings come from parents with a confirmed account.</p><Link className="button button-secondary" href="/sign-in">Sign in to rate</Link></>:
          <form onSubmit={save}>
            <fieldset className="star-picker"><legend><h3>{mine?'Your rating':`Rate this ${noun}`}</h3></legend>
              <div className="star-options">{[1,2,3,4,5].map(n=><label key={n} className={rating>=n?'picked':''}><input type="radio" name="rating" value={n} checked={rating===n} onChange={()=>setRating(n)}/><Star size={26} aria-hidden="true" className="star-icon"/><span className="sr-only">{n} star{n>1?'s':''}: </span><span className="star-text">{starLabels[n]}</span></label>)}</div>
            </fieldset>
            <div className="form-field"><label htmlFor={`${field}-comment`}>A few words for other parents <span className="optional">(optional)</span></label><textarea id={`${field}-comment`} rows={3} maxLength={reviewLimits.comment} value={comment} onChange={event=>setComment(event.target.value)} aria-describedby={`${field}-comment-help`}/><p id={`${field}-comment-help`} className="field-help">What worked, and for what age? Please leave out names, links and contact details. {comment.length}/{reviewLimits.comment}</p></div>
            {mine?.state==='held'&&<p className="form-notice">Your comment is waiting for a quick check. Only you can see it for now.</p>}
            {mine?.state==='hidden'&&<p className="form-notice">A moderator hid your comment{mine.moderationNote?`: ${mine.moderationNote}`:'.'} You can edit it and we&apos;ll check it again.</p>}
            {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="form-notice" role="status">{message}</p>}
            <div className="button-row"><Button type="submit" disabled={busy}>{busy?'Saving…':mine?'Update my rating':'Save my rating'}</Button>{mine&&<Button type="button" variant="secondary" disabled={busy} onClick={remove}>Remove my rating</Button>}</div>
          </form>}
        </div>
      </div>
      <div><h3 className="community-subtitle">{data.comments?`${data.comments} ${data.comments===1?'comment':'comments'}`:'Comments'}</h3>
        {data.reviews.length===0?<p className="rating-empty">No comments yet.</p>:<ul className="review-list">{data.reviews.map(review=><li key={review.id}>
          <p className="review-head"><Stars value={review.rating} size={16}/><span className="sr-only">{review.rating} out of 5 stars.</span><span>{review.mine?'You':'A Entrello parent'} · {monthYear(review.updatedAt)}</span></p>
          <p className="review-text">{review.comment}</p>
          {!review.mine&&library.authenticated&&(reporting===review.id?<ReportForm target="review" id={review.id} label="What is wrong with this comment?"/>:<button type="button" className="text-button" onClick={()=>setReporting(review.id)}><Flag size={14} aria-hidden="true"/>Report this comment</button>)}
        </li>)}</ul>}
      </div>
    </div>
    <details className="report-box"><summary><Flag size={16} aria-hidden="true"/>Report a problem with this {noun}</summary>
      <p className="field-help">Spotted a mistake, or something that isn&apos;t right for children? Tell us and an editor will check “{title}”.</p>
      <ReportForm target={kind} id={id} revisionId={revisionId} label="What kind of problem is it?"/>
    </details>
  </section>;
}
