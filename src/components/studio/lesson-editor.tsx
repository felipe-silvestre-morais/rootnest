'use client';
import {AccessField} from '@/components/premium/access-field';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {BookOpen,Copy,Eye,Save,Send,Undo2} from 'lucide-react';
import {agePresets,lessonMinutes,lessonTypes,type LessonDocument,type LessonType} from '@/features/authoring/document';
import {TagField} from '@/components/tag-field';
import {Button,ButtonLink} from '../ui/button';
import {SubjectTopicFields,defaultSubject,findTopic,type Topic} from './lesson-basics';
import {LessonPreview} from './lesson-preview';
import {PageComposer,type StudioAsset} from './page-composer';
import {DraftRecovery,forgetDraft} from './draft-recovery';
import {confirmAction} from '@/components/ui/confirm';
import {DeleteContribution} from './delete-contribution';
import {ReadAloudPanel,type ReadAloudVoice} from './read-aloud-panel';
import {DetailsRefresh,PageRedraw,useLessonTools,type LessonTool,type LessonToolCosts} from './ai-tools';
// live: an administrator editing an approved lesson in place; changes lists who changed it since.
type Snapshot={actorId:string;revisionId?:string;contributed?:boolean;editVersion:number;status:string;visibility?:string;frozen:boolean;live?:boolean;origin?:string;aiRequestId?:string|null;decision?:{action:string;reason:string}|null;document:LessonDocument;audio?:{fresh:boolean;createdAt:string}|null;changes?:{fields:string[];created_at:string;by_me:boolean}[];legacyPages?:unknown[]};
const statusLabels:Record<string,string>={draft:'Draft',pending:'In review',approved:'Approved',rejected:'Rejected',withdrawn:'Withdrawn'};
// mode="parent" (Spec 20): a parent's own lesson, without editorial tools, submitted with the contribution terms.
// aiTools: an administrator's draft offers AI page redraws and a details refresh.
export function LessonEditor({initial,topics,initialAssets,initialNotice='',mode='admin',voice,aiTools}:{initial:Snapshot;topics:Topic[];initialAssets:StudioAsset[];initialNotice?:string;mode?:'admin'|'parent';voice?:ReadAloudVoice;aiTools?:LessonToolCosts}){
  const router=useRouter(),parent=mode==='parent',api=parent?'/api/my-lessons':'/api/admin/lessons',home=parent?'/my-lessons':'/admin/lessons';
  const [agreeing,setAgreeing]=useState(false),[ownWork,setOwnWork]=useState(false),[rightsTransfer,setRightsTransfer]=useState(false);
  const [doc,setDoc]=useState(initial.document),[saved,setSaved]=useState(JSON.stringify(initial.document)),[version,setVersion]=useState(initial.editVersion),[assets,setAssets]=useState(initialAssets),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(initialNotice),[uploading,setUploading]=useState(false);
  const [known,setKnown]=useState(topics),[pickedSubject,setPickedSubject]=useState(defaultSubject(topics)),[typedTopic,setTypedTopic]=useState<string|null>(null),[customAge,setCustomAge]=useState(!agePresets.some(preset=>preset.min===initial.document.ageMin&&preset.max===initial.document.ageMax));
  const chosenTopic=known.find(topic=>topic.id===doc.topicId),subjectId=chosenTopic?.subjectId??pickedSubject,ageChoice=customAge?'custom':String(agePresets.findIndex(preset=>preset.min===doc.ageMin&&preset.max===doc.ageMax));
  function chooseTopic(title:string){setTypedTopic(title);patch('topicId',findTopic(known,subjectId,title)?.id??'');}
  function chooseAge(value:string){if(value==='custom'){setCustomAge(true);return;}const preset=agePresets[Number(value)];setCustomAge(false);setDoc({...doc,ageMin:preset.min,ageMax:preset.max});setNotice('');}
  const live=!!initial.live,published=initial.visibility==='public',dirty=JSON.stringify(doc)!==saved,locked=live?false:initial.frozen||initial.status!=='draft';
  const storageKey=`entrello:lesson-draft:${initial.actorId}:${initial.revisionId??'new'}`;
  const toolsOn=!parent&&!!aiTools&&!!initial.revisionId&&!locked&&!live,{tools,start,resolve}=useLessonTools(initial.revisionId,toolsOn),[pagesChanged,setPagesChanged]=useState(false);
  // Using a result only changes the form; the admin saves the draft as usual.
  function applyRedraw(tool:LessonTool){const index=(tool.page??1)-1,asset=tool.candidate;if(!asset||!doc.pages[index])return;
    setAssets([asset,...assets.filter(item=>item.id!==asset.id)]);setDoc({...doc,pages:doc.pages.map((page,i)=>i===index?{...page,assetId:asset.id}:page)});setPagesChanged(true);setError('');setNotice(`Page ${tool.page} replaced. Save your draft to keep it.`);void resolve(tool.id,'used');}
  function applyDetails(tool:LessonTool){const d=tool.details;if(!d)return;
    const minutes=lessonMinutes.reduce((best,value)=>Math.abs(value-d.minutes)<Math.abs(best-d.minutes)?value:best,lessonMinutes[0]);
    setDoc({...doc,title:d.title,description:d.description,minutes,objectives:d.objectives,prerequisites:d.prerequisites,tags:d.tags,parentGuidance:d.parentGuidance,answers:d.answers,pages:doc.pages.map((page,i)=>({...page,alt:d.alts[i]??page.alt})),...(doc.narration!==undefined&&d.narration?{narration:d.narration}:{})});
    setPagesChanged(false);setError('');setNotice('New details are in the form. Check them, then save your draft.');void resolve(tool.id,'used');}
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const anchor=(event.target as Element).closest('a[href]');
      if(!(anchor instanceof HTMLAnchorElement)||anchor.target==='_blank')return;
      const next=new URL(anchor.href,window.location.href);
      if(next.origin!==window.location.origin||next.pathname===window.location.pathname&&next.search===window.location.search)return;
      event.preventDefault();event.stopPropagation();
      void confirmAction({title:'Leave without saving?',message:'Your changes to this lesson are not saved yet.',confirmLabel:'Leave without saving',cancelLabel:'Keep editing',danger:true}).then(leave=>{if(leave)router.push(next.pathname+next.search+next.hash);});
    };
    window.addEventListener('beforeunload',warn);document.addEventListener('click',link,true);
    return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',link,true);};
  },[dirty,router]);
  function patch<K extends keyof LessonDocument>(key:K,value:LessonDocument[K]){setDoc({...doc,[key]:value});setNotice('');}
  // After a save the page is refreshed too, so going Back to it later shows the saved lesson and its new version,
  // not the copy the browser kept from before the save.
  async function save(event:React.FormEvent){event.preventDefault();if(!doc.tags.length){setError('Add at least one tag so parents can find this lesson.');return;}if(live&&published&&!(await confirmAction({title:'Save changes to a live lesson?',message:'Families see your changes as soon as you save.',confirmLabel:'Save changes'})))return;setBusy(true);setError('');setNotice('');
    try{let document=doc;
      // A topic typed here joins the subject when the draft is saved.
      if(!document.topicId){const created=await fetch('/api/admin/subjects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'topic',subjectId,title:typedTopic})});const topic=await created.json();if(!created.ok)throw new Error(topic.message);document={...doc,topicId:topic.topicId};setDoc(document);setKnown([...known,{id:topic.topicId,title:(typedTopic??'').trim(),subject:'',subjectId}]);}
      const response=await fetch(initial.revisionId?`${api}/${initial.revisionId}`:api,{method:initial.revisionId?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(initial.revisionId?{document,editVersion:version}:document)});const result=await response.json();if(!response.ok)throw new Error(result.message);setVersion(result.editVersion);setSaved(JSON.stringify(document));forgetDraft(storageKey);setNotice(live?(published?'Changes saved. Families see them now.':'Changes saved.'):parent?'Draft saved. Only you can see it until you submit it.':'Draft saved. Your lesson is private.');if(!initial.revisionId){router.replace(`${home}/${result.revisionId}?saved=1`);}else router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'Save failed. Your changes are still here.');}finally{setBusy(false);}
  }
  // Editorial workflow: the server re-renders this page with the new status.
  async function review(action:'submit'|'return'){setBusy(true);setError('');setNotice('');
    try{const response=await fetch(`/api/editorial/${initial.revisionId}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,editVersion:version})});if(!response.ok)throw new Error((await response.json()).message);setNotice(action==='submit'?'Submitted for review. Editing is paused until a reviewer decides.':'Back in draft. You can edit again.');router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'That did not work. Please try again.');}finally{setBusy(false);}
  }
  async function submitContribution(){setBusy(true);setError('');setNotice('');
    try{const response=await fetch(`${api}/${initial.revisionId}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'submit',editVersion:version,ownWork,rightsTransfer})});if(!response.ok)throw new Error((await response.json()).message);setAgreeing(false);setNotice('Submitted. A Entrello editor will review it; you will see their decision on My lessons.');router.refresh();}
    catch(error){setError(error instanceof Error?error.message:'That did not work. Please try again.');}finally{setBusy(false);}
  }
  // A new draft lesson from the last saved version; this one stays as it is.
  async function duplicate(){if(!(await confirmAction({title:'Make a new draft lesson?',message:dirty?'It copies the last saved version. Your unsaved changes here will be left behind.':'This lesson stays as it is.',confirmLabel:'Make a draft'})))return;setBusy(true);setError('');try{const response=await fetch(`${api}/${initial.revisionId}`,{method:'POST'});const data=await response.json();if(!response.ok)throw new Error(data.message);setSaved(JSON.stringify(doc));router.push(`${home}/${data.revisionId}?duplicated=1`);}catch(error){setError(error instanceof Error?error.message:'Could not duplicate the lesson.');}finally{setBusy(false);}}
  const state=live?`${published?'Published':statusLabels[initial.status]} · ${published?'changes show to families when you save':'changes save straight away'}`:locked?statusLabels[initial.status]??'Read-only':parent?'Private draft · only you and Entrello admins can see it':'Private draft';
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href={home}>{parent?'← My lessons':'← All lessons'}</Link><h1>{parent?'Make a lesson to share':'A little lesson, thoughtfully made.'}</h1>{!parent&&!initial.revisionId&&<Link className="text-link" href="/admin/lessons/new">Create with AI instead</Link>}<p>{state} · {dirty?'Unsaved changes':'All changes saved'}</p></div><span className="studio-book"><BookOpen size={42} aria-hidden="true"/></span></header>
    {/* One row of actions in one style: the status, then delete set apart, then the editorial actions and saving last. */}
    <div className="studio-toolbar"><span className={`studio-status is-${published?'published':initial.revisionId?initial.status:'new'}`}>{initial.revisionId?(published?'Published':statusLabels[initial.status]):'New lesson'}</span><div className="studio-actions">
      {!parent&&initial.revisionId&&!initial.frozen&&['draft','rejected'].includes(initial.status)&&initial.origin!=='human'&&<><DeleteContribution revisionId={initial.revisionId} title={doc.title} api="/api/admin/lessons" after="/admin/lessons?deleted=1" label="Delete draft" className="button button-danger-outline studio-action studio-delete"/><span className="studio-divider" aria-hidden="true"/></>}
      {initial.revisionId&&!parent&&<ButtonLink variant="secondary" className="studio-action" href={`/admin/review/${initial.revisionId}`}><Eye size={16} aria-hidden="true"/>Review page</ButtonLink>}
      {initial.revisionId&&initial.status==='draft'&&!initial.frozen&&<Button type="button" variant="secondary" className="studio-action" disabled={busy||uploading||dirty} onClick={()=>parent?setAgreeing(true):review('submit')} title={dirty?'Save your draft first':undefined}><Send size={16} aria-hidden="true"/>Submit for review</Button>}
      {initial.revisionId&&initial.status==='pending'&&<Button type="button" variant="secondary" className="studio-action" disabled={busy} onClick={()=>review('return')}><Undo2 size={16} aria-hidden="true"/>Return to draft</Button>}
      {/* Only Entrello's editors copy lessons; parents make a new one instead. */}
      {!parent&&initial.revisionId&&initial.status!=='draft'&&initial.status!=='pending'&&<Button type="button" variant="secondary" className="studio-action" disabled={busy||uploading} onClick={duplicate}><Copy size={16} aria-hidden="true"/>Duplicate as a new lesson</Button>}
      {!locked&&<Button type="submit" form="lesson-form" className="studio-action studio-save" disabled={busy||uploading}><Save size={16} aria-hidden="true"/>{busy?'Saving…':live?'Save changes':'Save draft'}</Button>}
    </div></div>
    {initial.origin==='ai'&&<p className="form-notice ai-draft-notice">AI-generated draft, not yet reviewed. Check every fact, word and picture before using it.{initial.aiRequestId&&<> <Link className="text-link" href={`/admin/ai/${initial.aiRequestId}`}>See how it was made</Link></>}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}{notice&&<p className="form-notice" role="status">{notice}</p>}
    {parent&&agreeing&&<section className="studio-section contribution-terms" aria-labelledby="terms-title"><h2 id="terms-title">Before you submit</h2><p>A Entrello editor will check your lesson against the same checklist as ours: facts, age fit, safety, rights and printing. They may publish it, ask for changes or explain why it can&apos;t be accepted.</p>
      <p><strong>You keep the copyright in your lesson.</strong> By submitting it, you give Entrello a permanent, worldwide, royalty-free licence to publish it, improve it, include it in paths and let families print it, even if you later delete your account. Until it is published you can delete it, and the licence ends. <Link className="text-link" href="/contribution-terms" target="_blank">Read the full terms</Link></p>
      <label className="checkbox-field"><input type="checkbox" checked={ownWork} onChange={event=>setOwnWork(event.target.checked)}/><span>I made these pages, or I have permission to use every image and word in them. They show no real children, private information, brands or logos.</span></label>
      <label className="checkbox-field"><input type="checkbox" checked={rightsTransfer} onChange={event=>setRightsTransfer(event.target.checked)}/><span>I give Entrello a licence to use this lesson, as set out in the terms.</span></label>
      <div className="button-row"><Button type="button" disabled={busy||!ownWork||!rightsTransfer} onClick={submitContribution}><Send size={16} aria-hidden="true"/>Submit for review</Button><Button type="button" variant="secondary" disabled={busy} onClick={()=>setAgreeing(false)}>Not yet</Button></div></section>}{initial.status==='pending'?<p className="form-notice">Waiting for editorial review. Editing is paused; return it to draft to make changes.</p>:live?published&&<p className="form-notice">This lesson is live. Families see your changes as soon as you save, without a new review.</p>:locked&&<p className="form-notice">{initial.status==='rejected'?'A reviewer rejected this lesson. Duplicate it as a new lesson to rework it.':initial.frozen?(parent?'This lesson is approved. Only Entrello editors can change it now.':'This lesson is approved. Only administrators can change it.'):'This lesson can no longer be edited. Duplicate it as a new lesson to rework it.'}</p>}
    {initial.decision&&['changes_requested','rejected'].includes(initial.decision.action)&&initial.status!=='pending'&&<p className="form-notice ai-draft-notice"><strong>{initial.decision.action==='rejected'?'Rejected by a reviewer':'A reviewer asked for changes'}:</strong> {initial.decision.reason}</p>}
    {!locked&&<DraftRecovery storageKey={storageKey} document={doc} editVersion={version} dirty={dirty} onRestore={(document,editVersion)=>{setDoc(document);setVersion(editVersion);setNotice('Unsaved changes restored. Review them and save your draft.');}}/>}
    <div className="studio-layout"><div className="studio-edit-column"><form id="lesson-form" onSubmit={save}><fieldset disabled={busy||locked||uploading}><legend className="sr-only">Lesson draft</legend><section className="studio-section"><h2>The big idea</h2><p className="studio-help">A clear goal and a few friendly words help parents begin with confidence.</p><p className="required-note">Fields marked * are required.</p><div className="studio-fields">
      <Field id="lesson-title" label="Lesson title" wide required><input id="lesson-title" value={doc.title} maxLength={180} required onChange={event=>patch('title',event.target.value)}/></Field>
      <Field id="lesson-summary" label="Summary" wide required><textarea id="lesson-summary" value={doc.description} maxLength={1200} rows={2} required onChange={event=>patch('description',event.target.value)}/></Field>
      <SubjectTopicFields prefix="lesson" topics={known} subjectId={subjectId} topic={typedTopic??chosenTopic?.title??''} canAddTopic={!parent} onSubject={id=>{setPickedSubject(id);setTypedTopic('');patch('topicId','');}} onTopic={chooseTopic}/>
      <Field id="lesson-age" label="Age" required><select id="lesson-age" required value={ageChoice} onChange={event=>chooseAge(event.target.value)}>{agePresets.map((preset,index)=><option key={preset.label} value={index}>{preset.label}</option>)}<option value="custom">Custom ages</option></select></Field>
      <Field id="lesson-difficulty" label="Difficulty" required><select id="lesson-difficulty" required value={doc.difficulty} onChange={event=>patch('difficulty',event.target.value as LessonDocument['difficulty'])}><option value="introductory">Introductory · a first discovery</option><option value="developing">Developing · a little practice</option><option value="challenging">Challenging · a bigger stretch</option></select></Field>
      {customAge&&<><Field id="age-min" label="Youngest age"><select id="age-min" value={doc.ageMin} onChange={event=>patch('ageMin',Number(event.target.value))}>{Array.from({length:11},(_,i)=><option key={i+3} value={i+3}>{i+3} years</option>)}</select></Field>
      <Field id="age-max" label="Oldest age"><select id="age-max" value={doc.ageMax} onChange={event=>patch('ageMax',Number(event.target.value))}>{Array.from({length:11},(_,i)=><option key={i+3} value={i+3}>{i+3} years</option>)}</select></Field></>}
      <Field id="lesson-minutes" label="About how long?" required><select id="lesson-minutes" required value={doc.minutes} onChange={event=>patch('minutes',Number(event.target.value))}>{lessonMinutes.map(value=><option key={value} value={value}>{value} minutes</option>)}</select></Field>
      <Field id="lesson-type" label="Lesson type" required><select id="lesson-type" required value={doc.activityType} onChange={event=>patch('activityType',event.target.value as LessonType)}>{Object.entries(lessonTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
      {!parent&&<AccessField id="lesson-access" kind="lesson" value={doc.premium??false} lockedFree={!!initial.contributed} onChange={premium=>patch('premium',premium)}/>}
      <Field id="lesson-objectives" label="Learning goals" wide help="Optional. One goal per line, up to eight."><textarea id="lesson-objectives" value={doc.objectives.join('\n')} rows={3} maxLength={4800} onChange={event=>patch('objectives',event.target.value?event.target.value.split('\n'):[])}/></Field>
      <TagField id="lesson-tags" tags={doc.tags??[]} onChange={tags=>patch('tags',tags)} help="Press Enter after each tag, such as volcanoes or times tables. At least one is needed to submit."/>
      <Field id="lesson-prerequisites" label="What to know first" wide help="Optional. One prerequisite per line, up to eight."><textarea id="lesson-prerequisites" value={doc.prerequisites.join('\n')} rows={2} maxLength={4800} onChange={event=>patch('prerequisites',event.target.value?event.target.value.split('\n'):[])}/></Field>
    </div></section>
    <PageComposer originals={!parent} pages={doc.pages} assets={assets} onChange={pages=>patch('pages',pages)} onAssets={setAssets} onNotice={setNotice} onError={setError} disabled={busy||locked||uploading} legacyCount={initial.legacyPages?.length??0} onWorking={setUploading}
      pageTools={toolsOn?(index,page)=><PageRedraw number={index+1} page={page} tool={tools.find(tool=>tool.kind==='page_edit'&&tool.page===index+1)} costs={aiTools!} disabled={busy||uploading} onStart={change=>start({action:'redraw',page:index+1,assetId:page.assetId,change})} onUse={applyRedraw} onDismiss={tool=>{void resolve(tool.id,'dismissed');}}/>:undefined}/>
    {toolsOn&&<DetailsRefresh pages={doc.pages} tool={tools.find(tool=>tool.kind==='details_refresh')} costs={aiTools!} disabled={busy||uploading} pagesChanged={pagesChanged} readAloud={doc.narration!==undefined} onStart={notes=>start({action:'refresh',assetIds:doc.pages.map(page=>page.assetId),notes})} onUse={applyDetails} onDismiss={tool=>{void resolve(tool.id,'dismissed');}}/>}
    <section className="studio-section"><h2>A helping hand for parents</h2><div className="studio-fields"><Field id="parent-guidance" label="Parent guidance" wide help="Optional. Preparation, materials and helpful teaching tips."><textarea id="parent-guidance" value={doc.parentGuidance} maxLength={4000} rows={4} onChange={event=>patch('parentGuidance',event.target.value)}/></Field><Field id="lesson-answers" label="Answers and discussion notes" wide help="Optional. One answer or note per line, up to twelve. Kept separate from the activity pages."><textarea id="lesson-answers" value={doc.answers.join('\n')} maxLength={7200} rows={3} onChange={event=>patch('answers',event.target.value?event.target.value.split('\n'):[])}/></Field></div></section></fieldset></form>
    {!parent&&voice&&initial.origin==='ai'&&doc.narration!==undefined&&<ReadAloudPanel revisionId={initial.revisionId} script={doc.narration} savedScript={(JSON.parse(saved) as LessonDocument).narration??''} initialAudio={initial.audio??null} voice={voice} disabled={busy||locked} onScript={value=>patch('narration',value)}/>}

    {!!initial.changes?.length&&<section className="studio-section"><h2>Changes since approval</h2><ul className="revision-list">{initial.changes.map(item=><li key={item.created_at}>{new Date(item.created_at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})} · {item.by_me?'You':'An administrator'} changed the {item.fields.join(', ')}</li>)}</ul></section>}
    </div><LessonPreview document={doc} revisionId={initial.revisionId} dirty={dirty}/></div></div>;
}
function Field({id,label,children,wide=false,required=false,help}:{id:string;label:string;children:React.ReactNode;wide?:boolean;required?:boolean;help?:string}){return <div className={`form-field ${wide?'studio-wide':''} ${required?'is-required':''}`}><label htmlFor={id}>{label}</label>{children}{help&&<p className="field-help">{help}</p>}</div>;}
