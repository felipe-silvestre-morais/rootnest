'use client';
import {useEffect,useState} from 'react';
import {ChevronDown,RefreshCw,Sparkles} from 'lucide-react';
import type {LessonPage} from '@/features/authoring/document';
import type {LessonTool} from '@/server/ai/lesson-tools';
import {confirmAction} from '@/components/ui/confirm';
import {Button} from '../ui/button';
import {PageViewer} from '@/components/catalogue/page-viewer';
import {AssetImage,assetUrl} from './asset-image';
export type {LessonTool};
// Shown before a redraw or refresh starts: the worst-case cost, or that the test provider is free.
export type LessonToolCosts={redraw:number;details:number;fake:boolean;problem:string|null};
const working=(tool:LessonTool)=>tool.status==='queued'||tool.status==='running';
const costText=(usd:number,fake:boolean)=>fake?'The test AI makes it at no cost.':`It costs up to about $${Math.max(0.01,usd).toFixed(2)}.`;

// A draft's page redraws and details refreshes, checked every few seconds while one is running.
export function useLessonTools(revisionId:string|undefined,enabled:boolean){
  const [tools,setTools]=useState<LessonTool[]>([]),[check,setCheck]=useState(0);
  useEffect(()=>{if(!enabled||!revisionId)return;let active=true;
    fetch(`/api/admin/lessons/${revisionId}/ai-tools`).then(response=>response.ok?response.json():null).then(data=>{if(active&&data)setTools(data.tools);}).catch(()=>{/* The next check tries again. */});
    return()=>{active=false;};},[enabled,revisionId,check]);
  const busy=tools.some(working);
  useEffect(()=>{if(!busy)return;const timer=setInterval(()=>setCheck(value=>value+1),3000);return()=>clearInterval(timer);},[busy]);
  async function start(body:object){const response=await fetch(`/api/admin/lessons/${revisionId}/ai-tools`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.message);setCheck(value=>value+1);}
  async function resolve(id:string,resolution:'used'|'dismissed'){setTools(current=>current.filter(tool=>tool.id!==id));await fetch(`/api/admin/lessons/${revisionId}/ai-tools`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:id,resolution})}).catch(()=>{});}
  return {tools,start,resolve};
}

// Under a page: ask for a change, wait, then compare the new page with the current one and choose.
export function PageRedraw({number,page,tool,costs,disabled,onStart,onUse,onDismiss}:{number:number;page:LessonPage;tool?:LessonTool;costs:LessonToolCosts;disabled:boolean;onStart:(change:string)=>Promise<void>;onUse:(tool:LessonTool)=>void;onDismiss:(tool:LessonTool)=>void}){
  const [open,setOpen]=useState(false),[change,setChange]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState('');
  const id=`redraw-${number}`;
  async function send(){
    if(change.trim().length<3){setError('Say what should change on this page.');return;}
    if(!(await confirmAction({title:`Redraw page ${number}?`,message:`The AI edits the current page as you asked and a reviewer checks it. ${costText(costs.redraw,costs.fake)} You choose whether to use the new page.`,confirmLabel:'Redraw page'})))return;
    setSending(true);setError('');
    try{await onStart(change.trim());setChange('');setOpen(false);}catch(problem){setError(problem instanceof Error?problem.message:'The redraw could not start. Please try again.');}finally{setSending(false);}
  }
  if(tool&&working(tool))return <div className="page-redraw is-working" role="status"><RefreshCw size={16} className="spin" aria-hidden="true"/><p><strong>Redrawing page {number}…</strong> This usually takes a minute or two. You can keep editing.<span className="field-help">You asked: {tool.change}</span></p></div>;
  if(tool?.candidate)return <div className="page-redraw is-ready" aria-label={`New version of page ${number}`}>
    <div className="page-redraw-compare"><figure><div className="page-redraw-image"><AssetImage id={page.assetId} alt={`Page ${number} now`}/><PageViewer src={()=>assetUrl(page.assetId)} label={`Current page ${number}`}/></div><figcaption>Current page</figcaption></figure><figure><div className="page-redraw-image"><AssetImage id={tool.candidate.id} alt={`Page ${number} redrawn`}/><PageViewer src={()=>assetUrl(tool.candidate!.id)} label={`New page ${number}`}/></div><figcaption>New page</figcaption></figure></div>
    <p className="field-help">You asked: {tool.change}</p>
    {tool.review&&<p className={`page-redraw-review${tool.review.verdict==='pass'?' is-pass':''}`}>{tool.review.verdict==='pass'?'The reviewer passed the new page.':`The reviewer found issues: ${tool.review.issues.map(issue=>issue.description).join(' ')||tool.review.summary}`}</p>}
    <div className="button-row"><Button type="button" disabled={disabled} onClick={()=>onUse(tool)}>Use new page</Button><Button type="button" variant="secondary" disabled={disabled} onClick={()=>onDismiss(tool)}>Keep current page</Button></div>
  </div>;
  return <div className="page-redraw">
    {tool&&<div className="form-error page-redraw-problem" role="alert"><p>{tool.outcome||'The redraw did not finish.'}</p><button type="button" className="text-link" onClick={()=>onDismiss(tool)}>Dismiss</button></div>}
    <button type="button" className="read-aloud-toggle page-redraw-toggle" aria-expanded={open} aria-controls={id} disabled={disabled||!page.assetId} onClick={()=>setOpen(!open)}><Sparkles size={16} aria-hidden="true"/>Redraw with AI<ChevronDown size={16} aria-hidden="true"/></button>
    {open&&<div className="page-redraw-form" id={id}><div className="form-field"><label htmlFor={`${id}-change`}>What should change?</label><textarea id={`${id}-change`} value={change} maxLength={1000} rows={3} onChange={event=>setChange(event.target.value)} placeholder="For example: the third apple is missing a stalk; make the title bigger."/><p className="field-help">The AI starts from this page and keeps everything you don&apos;t mention.</p></div>
      {error&&<p className="form-error" role="alert">{error}</p>}
      {costs.problem?<p className="form-notice">{costs.problem}</p>:<Button type="button" variant="secondary" disabled={disabled||sending} onClick={send}><Sparkles size={16} aria-hidden="true"/>{sending?'Starting…':`Redraw page ${number}`}</Button>}</div>}
  </div>;
}

// Rewrite the lesson's words from its current pages; the admin sees what came back and chooses whether to use it.
export function DetailsRefresh({pages,tool,costs,disabled,pagesChanged,readAloud,onStart,onUse,onDismiss}:{pages:LessonPage[];tool?:LessonTool;costs:LessonToolCosts;disabled:boolean;pagesChanged:boolean;readAloud:boolean;onStart:(notes:string)=>Promise<void>;onUse:(tool:LessonTool)=>void;onDismiss:(tool:LessonTool)=>void}){
  const [notes,setNotes]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState('');
  const ready=pages.length>0&&pages.every(page=>page.assetId);
  async function send(){
    if(!(await confirmAction({title:'Refresh the lesson details?',message:`The AI reads the current pages and writes the details again. ${costText(costs.details,costs.fake)} Nothing changes until you choose to use them.`,confirmLabel:'Refresh details'})))return;
    setSending(true);setError('');
    try{await onStart(notes.trim());setNotes('');}catch(problem){setError(problem instanceof Error?problem.message:'The refresh could not start. Please try again.');}finally{setSending(false);}
  }
  const d=tool?.details;
  return <section className="studio-section details-refresh" aria-labelledby="details-refresh-title">
    <h2 id="details-refresh-title"><RefreshCw size={20} aria-hidden="true"/>Refresh details with AI</h2>
    <p className="studio-help">Writes the title, summary, learning goals, tags, page descriptions, parent guidance{readAloud?', answers and the read-aloud script':' and answers'} again from the current pages. The topic, ages, difficulty and lesson type stay as they are.</p>
    {pagesChanged&&!tool&&<p className="form-notice">A page changed. Its description and the answers may no longer match.</p>}
    {tool&&working(tool)?<p className="form-notice" role="status"><RefreshCw size={15} className="spin" aria-hidden="true"/> Writing new details from the pages… This usually takes under a minute. You can keep editing.</p>
    :d?<div className="details-refresh-result"><p><strong>New details are ready.</strong></p>
      <dl className="details-refresh-list"><dt>Title</dt><dd>{d.title}</dd><dt>Summary</dt><dd>{d.description}</dd><dt>Also</dt><dd>{[`${d.objectives.length} learning goal${d.objectives.length===1?'':'s'}`,`${d.tags.length} tags`,`${d.alts.length} page description${d.alts.length===1?'':'s'}`,'parent guidance',`${d.answers.length} answer${d.answers.length===1?'':'s'}`,...(readAloud&&d.narration?['read-aloud script']:[])].join(', ')}</dd></dl>
      {d.notes.length>0&&<p className="field-help">Outside the length guide: {d.notes.join(' ')}</p>}
      <p className="field-help">Using them replaces those fields in the form. Check them, then save your draft.</p>
      <div className="button-row"><Button type="button" disabled={disabled} onClick={()=>onUse(tool!)}>Use these details</Button><Button type="button" variant="secondary" disabled={disabled} onClick={()=>onDismiss(tool!)}>Keep current details</Button></div></div>
    :<>{tool&&<div className="form-error page-redraw-problem" role="alert"><p>{tool.outcome||'The refresh did not finish.'}</p><button type="button" className="text-link" onClick={()=>onDismiss(tool)}>Dismiss</button></div>}
      <div className="form-field"><label htmlFor="details-refresh-notes">Notes for the AI</label><input id="details-refresh-notes" value={notes} maxLength={1200} onChange={event=>setNotes(event.target.value)} placeholder="Optional. For example: keep the answers short."/></div>
      {error&&<p className="form-error" role="alert">{error}</p>}
      {costs.problem?<p className="form-notice">{costs.problem}</p>:<div className="read-aloud-actions"><Button type="button" variant="secondary" disabled={disabled||sending||!ready} onClick={send}><RefreshCw size={16} aria-hidden="true"/>{sending?'Starting…':'Refresh details'}</Button>{!ready&&<span className="field-help">Add an image to every page first.</span>}</div>}</>}
  </section>;
}
