import Link from 'next/link';
import {notFound} from 'next/navigation';
import {Download} from 'lucide-react';
import {requireReviewer,validId} from '@/server/authoring/http';
import {getReview} from '@/server/editorial/service';
import {getPool} from '@/server/db/client';
import {ContentError} from '@/features/authoring/document';
import {SheetImage} from '@/components/studio/lesson-preview';
import {DecisionPanel,ReviewPrintChecks} from '@/components/editorial/review-panel';
import {EditorialHistory,RevisionStatus} from '@/components/editorial/history';
import {splitAnswer} from '@/features/catalogue/answers';
export const metadata={title:'Review a lesson'};
export const dynamic='force-dynamic';
const origins:Record<string,string>={human:'Created by a person',licensed:'Licensed',ai:'AI-generated'};

export default async function ReviewPage({params}:{params:Promise<{id:string}>}){
  const actor=await requireReviewer(),id=(await params).id;
  let data;
  try{validId(id);data=await getReview(getPool(),actor.id,id);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const {revision,pages,sources,history,revisions,aiRequest,canReview,isAdmin}=data;
  const list=(items:string[])=>items.length?<ul>{items.map((item,index)=><li key={index}>{item}</li>)}</ul>:<p className="field-help">None.</p>;
  return <div className="container studio-page">
    <header className="studio-title"><div><Link className="text-link" href="/admin/review">← Review queue</Link><h1>{revision.title}</h1><p>{revision.subject} · {revision.topic} · Ages {revision.age_min}–{revision.age_max} · {revision.difficulty}</p>
      <p className="review-badges"><RevisionStatus status={revision.status} visibility={revision.visibility}/>{revision.origin==='ai'&&<span className="status-pill status-queued">AI draft</span>}{revision.contributed&&<span className="status-pill status-parent">From a parent</span>}{revision.is_author&&<span className="status-pill status-paused">You wrote this</span>}</p></div></header>
    {(revision.tags as string[]).length>0&&<p className="studio-help"><strong>Tags:</strong> {(revision.tags as string[]).join(', ')}</p>}
    {revision.contributed&&<p className="form-notice">Made by a parent.{revision.agreed_at?` They confirmed the work is theirs to give and agreed that rights pass to Entrello on publication (${new Date(revision.agreed_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}).`:''} Check page rights with extra care: no real children, private information, brands or logos.</p>}
    {revision.origin==='ai'&&<p className="form-notice ai-draft-notice">AI-generated lesson. Check every word, number and picture.{aiRequest&&<> <Link className="text-link" href={`/admin/ai/${aiRequest}`}>See the AI trace and reviewer findings</Link></>}</p>}
    <div className="review-layout"><div className="review-main">
      <section className="studio-section" aria-labelledby="sheets-title"><h2 id="sheets-title">Pages as families will print them</h2><p className="studio-help">Watermarked A4 sheets, rendered from this exact revision.</p>
        <div className="review-sheets">{pages.map(page=><figure key={page.page_number} className="preview-sheet image-page-preview"><SheetImage src={`/api/lessons/${revision.id}/preview?page=${page.page_number}`} alt={`Page ${page.page_number}: ${page.alt_text}`}/><figcaption>Page {page.page_number} · {page.alt_text}</figcaption></figure>)}</div>
        <ReviewPrintChecks revisionId={revision.id}/>
        {revision.status==='approved'&&<a className="button button-secondary" href={`/api/lessons/${revision.id}/download?format=pdf`} download><Download size={16} aria-hidden="true"/>Download PDF</a>}
      </section>
      <section className="studio-section" aria-labelledby="data-title"><h2 id="data-title">Lesson data</h2><dl className="ai-plan">
        <div><dt>Summary</dt><dd>{revision.description||'—'}</dd></div><div><dt>Learning goals</dt><dd>{list(revision.objectives)}</dd></div><div><dt>What to know first</dt><dd>{list(revision.prerequisites)}</dd></div>
        <div><dt>Parent guidance</dt><dd className="guidance-text">{revision.parent_guidance||'—'}</dd></div><div><dt>Answers and discussion notes</dt><dd>{revision.answers.length?<ul className="answer-list">{revision.answers.map((item:string,index:number)=>{const {question,answer}=splitAnswer(item);return <li key={index}>{question&&<strong>{question}</strong>}{question&&answer?' ':''}{answer}</li>;})}</ul>:<p className="field-help">None.</p>}</dd></div>
        {revision.origin==='ai'&&<div><dt>Read-aloud</dt><dd>{revision.read_aloud_audio&&<audio className='review-read-aloud' controls preload='none' src={`/api/lessons/${revision.id}/read-aloud?v=${encodeURIComponent(new Date(revision.read_aloud_at).toISOString())}`}/>}<p className='field-help'>{!revision.read_aloud?.trim()?'No script yet.':!revision.read_aloud_audio?'No audio yet.':revision.read_aloud_fresh?'Audio made from this script.':'The audio is out of date: the script changed after it was made.'}</p>{revision.read_aloud?.trim()&&<details className='review-read-aloud-script'><summary>Show script</summary><p className='guidance-text'>{revision.read_aloud}</p></details>}</dd></div>}</dl></section>
      <section className="studio-section" aria-labelledby="rights-title"><h2 id="rights-title">Page rights</h2><ul className="rights-list">{pages.map(page=><li key={page.page_number}><strong>Page {page.page_number}</strong>{page.asset_id?<><span>{origins[page.origin]??page.origin} · {page.width} × {page.height} · {page.filename}</span><span>Source and rights: {page.rights}</span><span>Licence: {page.licence}</span></>:<span className="form-error">No complete page image. This revision cannot be approved.</span>}</li>)}</ul></section>
      <section className="studio-section" aria-labelledby="history-title"><h2 id="history-title">History</h2><EditorialHistory events={history}/>
</section>
    </div>
    <div className="review-side"><DecisionPanel revision={{id:revision.id,status:revision.status,visibility:revision.visibility,edit_version:revision.edit_version,origin:revision.origin,is_author:revision.is_author}} sources={sources} canReview={canReview} isAdmin={isAdmin}/>
      {actor.role==='admin'&&['draft','pending','rejected'].includes(revision.status)&&<p className="studio-help"><Link className="text-link" href={`/admin/lessons/${revision.id}`}>Open in Lesson Studio</Link></p>}</div></div>
  </div>;
}
