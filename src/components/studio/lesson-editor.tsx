'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {BookOpen,Save,Send,Undo2} from 'lucide-react';
import {lessonMinutes,lessonTypes,normalizeTag,tagLimit,tagPattern,type LessonDocument,type LessonType} from '@/features/authoring/document';
import {Button} from '../ui/button';
import {X} from 'lucide-react';
import {LessonPreview} from './lesson-preview';
import {PageComposer,type StudioAsset} from './page-composer';
import {DraftRecovery,forgetDraft} from './draft-recovery';
type Topic={id:string;title:string;subject:string};
type Snapshot={actorId:string;revisionId?:string;revisionNumber:number;editVersion:number;status:string;frozen:boolean;origin?:string;aiRequestId?:string|null;decision?:{action:string;reason:string}|null;document:LessonDocument;history:{id:string;revision_number:number;status:string}[];legacyPages?:unknown[]};
// mode="parent" (Spec 20): a parent's own lesson, without editorial tools, submitted with the contribution terms.
export function LessonEditor({initial,topics,initialAssets,initialNotice='',mode='admin'}:{initial:Snapshot;topics:Topic[];initialAssets:StudioAsset[];initialNotice?:string;mode?:'admin'|'parent'}){
  const router=useRouter(),parent=mode==='parent',api=parent?'/api/my-lessons':'/api/admin/lessons',home=parent?'/my-lessons':'/admin/lessons';
  const [agreeing,setAgreeing]=useState(false),[ownWork,setOwnWork]=useState(false),[rightsTransfer,setRightsTransfer]=useState(false);
  const [doc,setDoc]=useState(initial.document),[saved,setSaved]=useState(JSON.stringify(initial.document)),[version,setVersion]=useState(initial.editVersion),[assets,setAssets]=useState(initialAssets),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(initialNotice),[uploading,setUploading]=useState(false);
  const dirty=JSON.stringify(doc)!==saved,locked=initial.frozen||initial.status!=='draft';
  const storageKey=`rootnest:lesson-draft:${initial.actorId}:${initial.revisionId??'new'}`;
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const anchor=(event.target as Element).closest('a[href]');
      if(!(anchor instanceof HTMLAnchorElement)||anchor.target==='_blank')return;
      const next=new URL(anchor.href,window.location.href);
      if(next.origin!==window.location.origin||next.pathname===window.location.pathname&&next.search===window.location.search)return;
      if(!window.confirm('Leave without saving your changes?')){event.preventDefault();event.stopPropagation();}
    };
    window.addEventListener('beforeunload',warn);document.addEventListener('click',link,true);
    return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',link,true);};
  },[dirty]);
  function patch<K extends keyof LessonDocument>(key:K,value:LessonDocument[K]){setDoc({...doc,[key]:value});setNotice('');}
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');setNotice('');
    try{const response=await fetch(initial.revisionId?`${api}/${initial.revisionId}`:api,{method:initial.revisionId?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(initial.revisionId?{document:doc,editVersion:version}:doc)});const result=await response.json();if(!response.ok)throw new Error(result.message);setVersion(result.editVersion);setSaved(JSON.stringify(doc));forgetDraft(storageKey);setNotice(parent?'Draft saved. Only you can see it until you submit it.':'Draft saved. Your lesson is private.');if(!initial.revisionId){router.replace(`${home}/${result.revisionId}?saved=1`);}}
    catch(error){setError(error instanceof Error?error.message:'Save failed. Your changes are still here.');}finally{setBusy(false);}
  }
  // Editorial workflow: the server re-renders this page with the new status.
  async function review(action:'submit'|'return'){setBusy(true);setError('');setNotice('');
    try{const response=await fetch(`/api/editorial/${initial.revisionId}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,editVersion:version})});if(!response.ok)throw new Error((await response.json()).message);setNotice(action==='submit'?'Submitted for review. Editing is paused until a reviewer decides.':'Back in draft. You can edit again.');router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'That did not work. Please try again.');}finally{setBusy(false);}
  }
  async function submitContribution(){setBusy(true);setError('');setNotice('');
    try{const response=await fetch(`${api}/${initial.revisionId}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'submit',editVersion:version,ownWork,rightsTransfer})});if(!response.ok)throw new Error((await response.json()).message);setAgreeing(false);setNotice('Submitted. A Rootnest editor will review it; you will see their decision on My lessons.');router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'That did not work. Please try again.');}finally{setBusy(false);}
  }
  async function newRevision(){if(dirty&&!window.confirm('Create a revision from the last saved version? Your unsaved changes will be left behind.'))return;setBusy(true);setError('');try{const response=await fetch(`${api}/${initial.revisionId}`,parent?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'copy'})}:{method:'POST'});const data=await response.json();if(!response.ok)throw new Error(data.message);setSaved(JSON.stringify(doc));router.push(`${home}/${data.revisionId}`);}catch(error){setError(error instanceof Error?error.message:'Could not create a revision.');}finally{setBusy(false);}}
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href={home}>{parent?'← My lessons':'← All lessons'}</Link><h1>{parent?'Make a lesson to share':'A little lesson, thoughtfully made.'}</h1><p>Revision {initial.revisionNumber} · {locked?'Read-only':parent?'Private draft · only you can see it':'Private draft'} · {dirty?'Unsaved changes':'All changes saved'}</p></div><span className="studio-book"><BookOpen size={42} aria-hidden="true"/></span></header>
    <div className="studio-toolbar"><span className="studio-status">{initial.revisionId?`Revision ${initial.revisionNumber}`:'New lesson'}</span>{initial.revisionId&&!parent&&<Link className="text-link studio-review-link" href={`/admin/review/${initial.revisionId}`}>Review page</Link>}{initial.revisionId&&initial.status==='draft'&&!initial.frozen&&<Button type="button" variant="secondary" disabled={busy||uploading||dirty} onClick={()=>parent?setAgreeing(true):review('submit')} title={dirty?'Save your draft first':undefined}><Send size={16} aria-hidden="true"/>Submit for review</Button>}{initial.revisionId&&initial.status==='pending'&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>review('return')}><Undo2 size={16} aria-hidden="true"/>Return to draft</Button>}{initial.revisionId&&<Button type="button" variant="secondary" disabled={busy||uploading} onClick={newRevision}>Create new revision</Button>}<Button type="submit" form="lesson-form" disabled={busy||locked||uploading}><Save size={17} aria-hidden="true"/>{busy?'Saving…':'Save draft'}</Button></div>
    {initial.origin==='ai'&&<p className="form-notice ai-draft-notice">AI-generated draft, not yet reviewed. Check every fact, word and picture before using it.{initial.aiRequestId&&<> <Link className="text-link" href={`/admin/ai/${initial.aiRequestId}`}>See how it was made</Link></>}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}{notice&&<p className="form-notice" role="status">{notice}</p>}
    {parent&&agreeing&&<section className="studio-section contribution-terms" aria-labelledby="terms-title"><h2 id="terms-title">Before you submit</h2><p>A Rootnest editor will check your lesson against the same checklist as ours: facts, age fit, safety, rights and printing. They may publish it, ask for changes or explain why it can&apos;t be accepted.</p>
      <p><strong>When Rootnest publishes your lesson, all rights in it pass to Rootnest</strong>, so it can stay available, be improved and be printed by families, even if you later delete your account. Until then it stays yours and you can delete it. <Link className="text-link" href="/contribution-terms" target="_blank">Read the full terms</Link></p>
      <label className="checkbox-field"><input type="checkbox" checked={ownWork} onChange={event=>setOwnWork(event.target.checked)}/><span>I made these pages, or I have permission to use every image and word in them. They show no real children, private information, brands or logos.</span></label>
      <label className="checkbox-field"><input type="checkbox" checked={rightsTransfer} onChange={event=>setRightsTransfer(event.target.checked)}/><span>I agree that all rights in this lesson pass to Rootnest when it is published.</span></label>
      <div className="button-row"><Button type="button" disabled={busy||!ownWork||!rightsTransfer} onClick={submitContribution}><Send size={16} aria-hidden="true"/>Submit for review</Button><Button type="button" variant="secondary" disabled={busy} onClick={()=>setAgreeing(false)}>Not yet</Button></div></section>}{initial.status==='pending'?<p className="form-notice">Waiting for editorial review. Editing is paused; return it to draft to make changes.</p>:locked&&<p className="form-notice">This revision is preserved. Create a new revision to make changes.</p>}
    {initial.decision&&['changes_requested','rejected'].includes(initial.decision.action)&&initial.status!=='pending'&&<p className="form-notice ai-draft-notice"><strong>{initial.decision.action==='rejected'?'Rejected by a reviewer':'A reviewer asked for changes'}:</strong> {initial.decision.reason}{initial.decision.action==='rejected'?' Create a new revision to rework it.':''}</p>}
    {!locked&&<DraftRecovery storageKey={storageKey} document={doc} editVersion={version} dirty={dirty} onRestore={(document,editVersion)=>{setDoc(document);setVersion(editVersion);setNotice('Unsaved changes restored. Review them and save your draft.');}}/>}
    <div className="studio-layout"><div className="studio-edit-column"><form id="lesson-form" onSubmit={save}><fieldset disabled={busy||locked||uploading}><legend className="sr-only">Lesson draft</legend><section className="studio-section"><h2>The big idea</h2><p className="studio-help">A clear goal and a few friendly words help parents begin with confidence.</p><div className="studio-fields">
      <Field id="lesson-title" label="Lesson title" wide><input id="lesson-title" value={doc.title} maxLength={180} required onChange={event=>patch('title',event.target.value)}/></Field>
      <Field id="lesson-summary" label="Summary" wide><textarea id="lesson-summary" value={doc.description} maxLength={1200} rows={2} onChange={event=>patch('description',event.target.value)}/></Field>
      <Field id="lesson-topic" label="Subject and topic" wide><select id="lesson-topic" value={doc.topicId} required onChange={event=>patch('topicId',event.target.value)}><option value="" disabled>Choose a topic</option>{topics.map(topic=><option key={topic.id} value={topic.id}>{topic.subject} · {topic.title}</option>)}</select></Field>
      <Field id="age-min" label="Youngest age"><select id="age-min" value={doc.ageMin} onChange={event=>patch('ageMin',Number(event.target.value))}>{Array.from({length:11},(_,i)=><option key={i+3} value={i+3}>{i+3} years</option>)}</select></Field>
      <Field id="age-max" label="Oldest age"><select id="age-max" value={doc.ageMax} onChange={event=>patch('ageMax',Number(event.target.value))}>{Array.from({length:11},(_,i)=><option key={i+3} value={i+3}>{i+3} years</option>)}</select></Field>
      <Field id="lesson-difficulty" label="Difficulty" wide><select id="lesson-difficulty" value={doc.difficulty} onChange={event=>patch('difficulty',event.target.value as LessonDocument['difficulty'])}><option value="introductory">Introductory · a first discovery</option><option value="developing">Developing · a little practice</option><option value="challenging">Challenging · a bigger stretch</option></select></Field>
      <Field id="lesson-minutes" label="About how long?"><select id="lesson-minutes" value={doc.minutes} onChange={event=>patch('minutes',Number(event.target.value))}>{lessonMinutes.map(value=><option key={value} value={value}>{value} minutes</option>)}</select></Field>
      <Field id="lesson-type" label="Lesson type"><select id="lesson-type" value={doc.activityType} onChange={event=>patch('activityType',event.target.value as LessonType)}>{Object.entries(lessonTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
      <Field id="lesson-objectives" label="Learning goals" wide help="One goal per line, up to eight."><textarea id="lesson-objectives" value={doc.objectives.join('\n')} rows={3} maxLength={4800} onChange={event=>patch('objectives',event.target.value.split('\n'))}/></Field>
      <TagField tags={doc.tags??[]} onChange={tags=>patch('tags',tags)}/>
      <Field id="lesson-prerequisites" label="What to know first" wide help="Optional. One prerequisite per line, up to eight."><textarea id="lesson-prerequisites" value={doc.prerequisites.join('\n')} rows={2} maxLength={4800} onChange={event=>patch('prerequisites',event.target.value?event.target.value.split('\n'):[])}/></Field>
    </div></section>
    <PageComposer pages={doc.pages} assets={assets} onChange={pages=>patch('pages',pages)} onAssets={setAssets} onNotice={setNotice} onError={setError} disabled={busy||locked||uploading} legacyCount={initial.legacyPages?.length??0} onWorking={setUploading}/>
    <section className="studio-section"><h2>A helping hand for parents</h2><div className="studio-fields"><Field id="parent-guidance" label="Parent guidance" wide help="Preparation, materials and helpful teaching tips."><textarea id="parent-guidance" value={doc.parentGuidance} maxLength={4000} rows={4} onChange={event=>patch('parentGuidance',event.target.value)}/></Field><Field id="lesson-answers" label="Answers and discussion notes" wide help="Optional. One answer or note per line, up to twelve. Kept separate from the activity pages."><textarea id="lesson-answers" value={doc.answers.join('\n')} maxLength={7200} rows={3} onChange={event=>patch('answers',event.target.value?event.target.value.split('\n'):[])}/></Field></div></section></fieldset></form>

    {initial.history.length>0&&<section className="studio-section"><h2>Revision history</h2><ul className="revision-list">{initial.history.map(item=><li key={item.id}><Link href={`${home}/${item.id}`} aria-current={item.id===initial.revisionId?'page':undefined}>Revision {item.revision_number} · {item.status}</Link></li>)}</ul></section>}
    </div><LessonPreview document={doc} revisionId={initial.revisionId} dirty={dirty}/></div></div>;
}
function Field({id,label,children,wide=false,help}:{id:string;label:string;children:React.ReactNode;wide?:boolean;help?:string}){return <div className={`form-field ${wide?'studio-wide':''}`}><label htmlFor={id}>{label}</label>{children}{help&&<p className="field-help">{help}</p>}</div>;}
// Comma or Enter adds a tag. Required before submitting; parents search and browse by them.
function TagField({tags,onChange}:{tags:string[];onChange:(tags:string[])=>void}){
  const [draft,setDraft]=useState(''),[problem,setProblem]=useState('');
  function add(){const tag=normalizeTag(draft);setProblem('');if(!tag)return;if(!tagPattern.test(tag))return setProblem('Use 2–40 letters and numbers.');if(tags.includes(tag)){setDraft('');return;}if(tags.length>=tagLimit)return setProblem(`Use up to ${tagLimit} tags.`);onChange([...tags,tag]);setDraft('');}
  return <div className="form-field studio-wide"><label htmlFor="lesson-tags">Tags</label>
    {tags.length>0&&<ul className="tag-editor">{tags.map(tag=><li key={tag}>{tag}<button type="button" aria-label={`Remove tag ${tag}`} onClick={()=>onChange(tags.filter(item=>item!==tag))}><X size={13} aria-hidden="true"/></button></li>)}</ul>}
    <input id="lesson-tags" value={draft} maxLength={40} disabled={tags.length>=tagLimit} onChange={event=>setDraft(event.target.value.replace(/,/g,''))} onBlur={add} onKeyDown={event=>{if(event.key==='Enter'||event.key===','){event.preventDefault();add();}}}/>
    {problem&&<p className="form-error" role="alert">{problem}</p>}<p className="field-help">{tags.length} of {tagLimit}. Press Enter after each tag, such as volcanoes or times tables. At least one is needed to submit.</p></div>;
}
