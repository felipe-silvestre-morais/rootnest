'use client';
import Link from 'next/link';
import {useEffect,useState,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import {TagField} from '../tag-field';
import {ArrowDown,ArrowUp,BookmarkPlus,Check,GripVertical,History,Plus,Route,Share2,Trash2,Users,X} from 'lucide-react';
import {validatePath,type PathDocument} from '@/features/paths/document';
import type {LessonOption,ParentPath,ParentStep} from '@/server/paths/parent';
import {Button} from '../ui/button';
import {AddToPlan} from '../plans/add-to-plan';
import {pathHref} from './path-card';

type Options={subjects:{id:string;name:string}[];lessons:LessonOption[]};
type Info={title:string;subject:string;subjectId:string;ageMin:number|null;ageMax:number|null;minutes:number;state:ParentStep['state']};
const subscribe=(run:()=>void)=>{window.addEventListener('storage',run);return()=>window.removeEventListener('storage',run);};
const notices:Record<string,string>={created:'Your path is saved. Only you can see it until you share it.',saved:'Saved as a new version.',adapted:'Your own copy is ready. Change anything you like; the original stays as it is.',restored:'That version is back as the newest one.',partial:'That version is back. Lessons that are no longer available were left out.',
  shared:'Shared with the community. Families can now find it in Learning paths.',unshared:'Sharing stopped. Families who saved it keep their copy.',kept:'Saved. The new version could not be shared, so families still see the last shared version. See “Share with the community” below.'};
const ages=Array.from({length:11},(_,i)=>i+3);

export function ParentPathEditor({path,options,actorId,notice=''}:{path:ParentPath|null;options:Options;actorId:string;notice?:string}){
  const router=useRouter(),savedSubjects=new Set(options.lessons.map(lesson=>lesson.subjectId));
  const firstSubject=options.subjects.find(subject=>savedSubjects.has(subject.id))?.id??options.subjects[0]?.id??'';
  const initial=path?.document??{title:'',description:'',subjectId:firstSubject,ageMin:3,ageMax:13,goal:'',prerequisites:[],tags:[],revisionIds:[]};
  const [doc,setDoc]=useState<PathDocument>(initial),[saved,setSaved]=useState(JSON.stringify(initial)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(notices[notice]??''),[announce,setAnnounce]=useState(''),[query,setQuery]=useState(''),[fitOnly,setFitOnly]=useState(false),[dragging,setDragging]=useState<number|null>(null);
  const dirty=JSON.stringify(doc)!==saved,storageKey=`rootnest:my-path:${actorId}:${path?.pathId??'new'}`;
  const recovered=useSyncExternalStore(subscribe,()=>{try{return sessionStorage.getItem(storageKey);}catch{return null;}},()=>null);
  useEffect(()=>{if(!dirty)return;try{sessionStorage.setItem(storageKey,JSON.stringify({document:doc,base:path?.revisionId??null}));}catch{}const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,doc,storageKey,path?.revisionId]);

  const info=new Map<string,Info>();for(const lesson of options.lessons)info.set(lesson.id,lesson);for(const step of path?.steps??[])info.set(step.revisionId,step);
  const chosen=doc.revisionIds.map(id=>({id,...(info.get(id)??{title:'A lesson that is no longer available',subject:'',subjectId:'',ageMin:null,ageMax:null,minutes:0,state:'unavailable' as const})}));
  const chosenLessons=new Set([...options.lessons.filter(lesson=>doc.revisionIds.includes(lesson.id)).map(lesson=>lesson.lessonId),...(path?.steps??[]).filter(step=>doc.revisionIds.includes(step.revisionId)).map(step=>step.lessonId)]);
  const subjectName=options.subjects.find(subject=>subject.id===doc.subjectId)?.name??'this subject';
  const fits=(item:{ageMin:number|null;ageMax:number|null})=>item.ageMin!=null&&item.ageMax!=null&&item.ageMin<=doc.ageMin&&item.ageMax>=doc.ageMax;
  const inSubject=options.lessons.filter(lesson=>lesson.subjectId===doc.subjectId);
  const shelf=inSubject.filter(lesson=>lesson.title.toLowerCase().includes(query.trim().toLowerCase())&&(!fitOnly||fits(lesson)));
  const others=options.subjects.map(subject=>({...subject,count:options.lessons.filter(lesson=>lesson.subjectId===subject.id).length})).filter(subject=>subject.id!==doc.subjectId&&subject.count>0);
  const minutes=chosen.reduce((sum,item)=>sum+item.minutes,0);

  function patch<K extends keyof PathDocument>(key:K,value:PathDocument[K]){setDoc(current=>({...current,[key]:value}));setMessage('');}
  function move(from:number,to:number){if(to<0||to>=doc.revisionIds.length||from===to)return;const ids=[...doc.revisionIds],[id]=ids.splice(from,1);ids.splice(to,0,id);patch('revisionIds',ids);setAnnounce(`Moved “${chosen[from].title}” to position ${to+1} of ${ids.length}.`);}
  function remove(index:number){patch('revisionIds',doc.revisionIds.filter((_,i)=>i!==index));setAnnounce(`Removed “${chosen[index].title}” from the path.`);}
  function add(lesson:LessonOption){patch('revisionIds',[...doc.revisionIds,lesson.id]);setAnnounce(`Added “${lesson.title}” as step ${doc.revisionIds.length+1}.`);}
  function finish(next:string){try{sessionStorage.removeItem(storageKey);}catch{}setSaved(JSON.stringify(doc));router.replace(next);router.refresh();}
  async function request(url:string,init:RequestInit){const response=await fetch(url,{...init,headers:{'Content-Type':'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.message);return data;}
  async function run(work:()=>Promise<void>,fallback:string){setBusy(true);setError('');try{await work();}catch(error){setError(error instanceof Error?error.message:fallback);setBusy(false);}}
  const save=(event:React.FormEvent)=>{event.preventDefault();if(doc.ageMin>doc.ageMax)return setError('Choose the youngest age first.');if(!doc.revisionIds.length)return setError('Add at least one lesson from your library.');
    void run(async()=>{const data=await request(path?`/api/my-paths/${path.pathId}`:'/api/my-paths',{method:path?'PUT':'POST',body:JSON.stringify(path?{document:doc,baseRevisionId:path.revisionId}:{document:doc})});
      finish(`/my-paths/${data.pathId}?notice=${!path?'created':data.sharing==='kept'?'kept':'saved'}`);},'Could not save. Your changes are still here.');};
  const restore=(revisionId:string)=>{if(dirty&&!window.confirm('Bring back that version? Your unsaved changes in this tab will be replaced.'))return;
    void run(async()=>{const data=await request(`/api/my-paths/${path!.pathId}`,{method:'POST',body:JSON.stringify({action:'restore',revisionId,baseRevisionId:path!.revisionId})});finish(`/my-paths/${path!.pathId}?notice=${data.leftOut?'partial':'restored'}`);},'Could not bring back that version.');};
  const share=(action:'share'|'unshare')=>{if(action==='unshare'&&!window.confirm('Stop sharing this path? New families will no longer find it. Families who saved it keep their copy.'))return;
    void run(async()=>{await request(`/api/my-paths/${path!.pathId}`,{method:'POST',body:JSON.stringify({action,baseRevisionId:path!.revisionId})});finish(`/my-paths/${path!.pathId}?notice=${action==='share'?'shared':'unshared'}`);},'Could not change sharing. Please try again.');};
  const destroy=()=>{if(!window.confirm(path!.share.shared||path!.history.some(row=>row.shared)?`Delete “${path!.title}”? It stops being shared and leaves My paths. Families who saved it keep their copy.`:`Delete “${path!.title}” and all its versions? This cannot be undone.`))return;
    void run(async()=>{await request(`/api/my-paths/${path!.pathId}`,{method:'DELETE'});try{sessionStorage.removeItem(storageKey);}catch{}router.push('/my-paths?deleted=1');},'Could not delete this path.');};
  let recovery:PathDocument|null=null;try{if(recovered&&recovered.length<128*1024){const r=JSON.parse(recovered);if((r.base??null)===(path?.revisionId??null)){validatePath(r.document,true);recovery=r.document;}}}catch{}

  return <div className="container my-path-page">
    <header className="my-path-header"><Link className="text-link" href="/my-paths">← My paths</Link><div className="my-path-title"><span className="studio-book" aria-hidden="true"><Route size={34}/></span><div>
      <h1>{path?doc.title||'Your path':'Make a learning path'}</h1>
      <p>{path?<>Version {path.revisionNumber} · {path.share.shared?<strong className="share-pill is-shared"><Users size={14} aria-hidden="true"/>Shared with the community</strong>:<strong className="share-pill">Only you can see it</strong>}</>:'Pick lessons you saved, put them in a good order, and save. You can share it with other families afterwards.'}</p>
      {path?.adaptedFrom&&<p className="adapted-note">Adapted from {path.adaptedFromHref?<Link href={pathHref(path.adaptedFromHref.title,path.adaptedFromHref.pathId)}>“{path.adaptedFrom}”</Link>:`“${path.adaptedFrom}”`} {path.adaptedFromParent?'shared by a Rootnest parent':'by Rootnest'}</p>}</div></div>
      {path&&<div className="my-path-plan"><AddToPlan kind="path" id={path.pathId} revisionId={path.revisionId}/></div>}</header>
    {message&&<p role="status" className="form-notice">{message}</p>}<p className="sr-only" aria-live="polite">{announce}</p>
    {!dirty&&recovery&&JSON.stringify(recovery)!==saved&&<div className="form-notice"><p>Unsaved changes to this path were found in this tab.</p><Button type="button" variant="secondary" onClick={()=>setDoc(recovery!)}>Restore unsaved changes</Button></div>}
    {!options.lessons.length&&<section className="library-empty my-path-empty"><BookmarkPlus size={36} aria-hidden="true"/><h2>Start by saving a few lessons</h2><p>Paths are made from lessons in your library. Open Explore, choose <strong>Save lesson</strong> on the ones you like, then come back here.</p><Link className="button button-primary" href="/explore">Find lessons in Explore</Link></section>}

    <form id="my-path-form" onSubmit={save}><fieldset disabled={busy} className="my-path-steps">
      <legend className="sr-only">Your learning path</legend>
      <section className="builder-card" aria-labelledby="step-about"><h2 id="step-about"><span className="builder-step" aria-hidden="true">1</span>What is it about?</h2>
        <div className="form-field"><label htmlFor="my-path-title">Path name</label><input id="my-path-title" required maxLength={180} value={doc.title} placeholder="For example, Autumn nature walk" onChange={e=>patch('title',e.target.value)}/></div>
        <fieldset className="builder-subjects"><legend>Subject</legend><p className="field-help">Only lessons from this subject are shown in step 2.</p><div className="chip-row">{options.subjects.map(subject=>{const count=options.lessons.filter(lesson=>lesson.subjectId===subject.id).length;return <label key={subject.id} className={`choice-chip${count?"":" is-empty"}`}><input type="radio" name="my-path-subject" value={subject.id} checked={doc.subjectId===subject.id} onChange={()=>patch('subjectId',subject.id)}/><span>{subject.name}<small>{count} saved</small></span></label>;})}</div></fieldset>
        <fieldset className="builder-ages"><legend>For ages</legend><div className="age-range">{([['ageMin','From'],['ageMax','to']] as const).map(([key,label])=><div key={key} className="form-field"><label htmlFor={`my-path-${key}`}>{label}</label><select id={`my-path-${key}`} value={doc[key]} onChange={e=>patch(key,Number(e.target.value))}>{ages.map(age=><option key={age} value={age}>{age} years</option>)}</select></div>)}</div>
          {doc.ageMin>doc.ageMax&&<p className="form-error" role="alert">Choose the youngest age first.</p>}</fieldset>
      </section>

      <section className="builder-card" aria-labelledby="step-lessons"><h2 id="step-lessons"><span className="builder-step" aria-hidden="true">2</span>Choose lessons and put them in order</h2>
        <div className="builder-columns">
          <div className="builder-shelf" role="region" aria-labelledby="shelf-title"><h3 id="shelf-title">Your saved {subjectName} lessons</h3>
            {inSubject.length>6&&<div className="form-field"><label htmlFor="my-path-find">Search your saved lessons</label><input id="my-path-find" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></div>}
            {inSubject.length>0&&<label className="checkbox-field"><input type="checkbox" checked={fitOnly} onChange={e=>setFitOnly(e.target.checked)}/><span>Only lessons for ages {doc.ageMin}–{doc.ageMax}</span></label>}
            {shelf.length?<ul className="shelf-list">{shelf.map(lesson=>{const added=chosenLessons.has(lesson.lessonId);return <li key={lesson.id} className={added?'is-added':undefined}><div><strong>{lesson.title}</strong><p>Ages {lesson.ageMin}–{lesson.ageMax} · {lesson.minutes} min{lesson.state==='retired'?' · Retired from Explore':''}</p></div>
              <button type="button" className="button button-secondary shelf-add" disabled={added||doc.revisionIds.length>=30} onClick={()=>add(lesson)}>{added?<><Check size={16} aria-hidden="true"/>Added</>:<><Plus size={16} aria-hidden="true"/>Add</>}<span className="sr-only"> “{lesson.title}”</span></button></li>;})}</ul>
            :<div className="shelf-empty"><p>{inSubject.length?'No saved lessons match. Try another word or include other ages.':`You haven’t saved any ${subjectName} lessons yet.`}</p>
              {!inSubject.length&&<Link className="button button-secondary" href={`/explore?subject=${doc.subjectId}`}>Find {subjectName} lessons to save</Link>}
              {!inSubject.length&&others.length>0&&<p className="field-help">You have saved lessons in {others.map(subject=>`${subject.name} (${subject.count})`).join(', ')}. Choose that subject in step 1 to use them.</p>}</div>}
          </div>
          <div className="builder-path" role="region" aria-labelledby="order-title"><h3 id="order-title">Your path</h3><p className="field-help">{chosen.length?`${chosen.length} ${chosen.length===1?'lesson':'lessons'} · about ${minutes} min. Use the arrows, the step number or drag to reorder.`:'Lessons you add appear here, in order.'}</p>
            {chosen.length?<ol className="path-order">{chosen.map((item,index)=><li key={item.id} draggable={!busy} className={dragging===index?'is-dragging':undefined}
              onDragStart={event=>{setDragging(index);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(index));}} onDragEnd={()=>setDragging(null)}
              onDragOver={event=>{if(dragging!==null){event.preventDefault();event.dataTransfer.dropEffect='move';}}} onDrop={event=>{event.preventDefault();if(dragging!==null)move(dragging,index);setDragging(null);}}>
              <span className="order-handle" aria-hidden="true"><GripVertical size={16}/></span>
              <label className="sr-only" htmlFor={`position-${item.id}`}>Step number for “{item.title}”</label><select id={`position-${item.id}`} className="position-select" value={index} onChange={e=>move(index,Number(e.target.value))}>{chosen.map((_,i)=><option key={i} value={i}>{i+1}</option>)}</select>
              <div className="order-copy"><strong>{item.title}</strong><p>{item.state==='unavailable'?'No longer available. Remove it before saving.':`Ages ${item.ageMin}–${item.ageMax} · ${item.minutes} min`}</p>
                {item.state==='retired'&&<p className="availability-label">Retired from Explore · fine for you, but it stops the path being shared</p>}
                {item.state!=='unavailable'&&item.subjectId&&item.subjectId!==doc.subjectId&&<p className="age-note">From {item.subject}</p>}{item.state!=='unavailable'&&!fits(item)&&<p className="age-note">Ages {item.ageMin}–{item.ageMax}, outside this path&apos;s ages</p>}</div>
              <div className="order-actions"><button type="button" className="icon-square" aria-label={`Move “${item.title}” up`} disabled={index===0} onClick={()=>move(index,index-1)}><ArrowUp size={17}/></button><button type="button" className="icon-square" aria-label={`Move “${item.title}” down`} disabled={index===chosen.length-1} onClick={()=>move(index,index+1)}><ArrowDown size={17}/></button>
                <button type="button" className="icon-square" aria-label={`Remove “${item.title}”`} onClick={()=>remove(index)}><X size={17}/></button></div></li>)}</ol>
            :<div className="path-order-empty"><Route size={28} aria-hidden="true"/><p>Add lessons from the list to build your path.</p></div>}
            {doc.revisionIds.length>=30&&<p className="field-help">A path can hold up to 30 lessons.</p>}
          </div>
        </div>
      </section>

      <section className="builder-card builder-tags"><TagField id="my-path-tags" tags={doc.tags??[]} onChange={tags=>patch('tags',tags)} help="Press Enter after each tag, such as space or bedtime. At least one is needed to share this path."/></section>

      <details className="builder-card builder-notes" open={!!(doc.description||doc.goal||doc.prerequisites.length)}><summary><span className="builder-step" aria-hidden="true">3</span>Add notes for whoever follows it <span className="optional">(optional)</span></summary>
        <div className="form-field"><label htmlFor="my-path-description">A short summary</label><textarea id="my-path-description" rows={2} maxLength={1200} value={doc.description} onChange={e=>patch('description',e.target.value)}/></div>
        <div className="form-field"><label htmlFor="my-path-goal">What you hope they will learn</label><textarea id="my-path-goal" rows={2} maxLength={1200} value={doc.goal} onChange={e=>patch('goal',e.target.value)}/></div>
        <div className="form-field"><label htmlFor="my-path-before">Before you begin</label><textarea id="my-path-before" rows={2} maxLength={4800} value={doc.prerequisites.join('\n')} onChange={e=>patch('prerequisites',e.target.value?e.target.value.split('\n'):[])}/><p className="field-help">Things to gather or know first, one per line, up to eight.</p></div>
      </details>
    </fieldset>
    <div className="save-bar">{error&&<p role="alert" className="form-error">{error}</p>}<p className="save-state">{dirty?'You have unsaved changes.':path?'All changes saved.':'Nothing saved yet.'}</p><Button type="submit" disabled={busy||(!dirty&&!!path)}>{busy?'Saving…':path?'Save new version':'Save path'}</Button></div></form>

    {path&&<section className="builder-card share-card" aria-labelledby="share-title"><h2 id="share-title"><Share2 size={20} aria-hidden="true"/> Share with the community</h2>
      <p>Sharing adds this path to <Link href="/paths?from=parents">Learning paths</Link> for every family, shown as “Shared by a Rootnest parent”. Your name is never shown. Every lesson in it has already been checked by a Rootnest editor, so there is no wait. Families can save, rate, adapt and report it, and new versions you save are shared too. You can stop sharing whenever you like.</p>
      {path.share.blocked?<p className="form-error">A Rootnest moderator stopped sharing this path: {path.share.blocked}</p>
      :path.share.shared?<><p className="form-notice">Shared{path.share.sharedVersion!==path.revisionNumber?` (version ${path.share.sharedVersion}; your newest version can’t be shared yet)`:''}. <Link className="text-link" href={pathHref(path.title,path.pathId)}>See it as other families do</Link></p>
        {path.share.problems.length>0&&<ul className="share-problems">{path.share.problems.map(problem=><li key={problem}>{problem}</li>)}</ul>}
        <div className="button-row">{path.share.sharedVersion!==path.revisionNumber&&!path.share.problems.length&&<Button type="button" disabled={busy||dirty} onClick={()=>share('share')}>Share the newest version</Button>}<Button type="button" variant="secondary" disabled={busy} onClick={()=>share('unshare')}>Stop sharing</Button></div></>
      :<>{path.share.problems.length>0&&<ul className="share-problems">{path.share.problems.map(problem=><li key={problem}>{problem}</li>)}</ul>}
        {dirty&&<p className="field-help">Save your changes first, then share.</p>}
        <Button type="button" disabled={busy||dirty||path.share.problems.length>0} onClick={()=>share('share')}><Users size={17} aria-hidden="true"/>Share with the community</Button></>}
    </section>}

    {path&&<section className="builder-card" aria-labelledby="my-path-history"><h2 id="my-path-history"><History size={20} aria-hidden="true"/> Earlier versions</h2><p className="studio-help">Every save keeps the earlier version. Plans and families that use an earlier version keep it.</p>
      <ul className="version-list">{path.history.map(row=><li key={row.revisionId}><span>Version {row.revisionNumber} · {new Date(row.createdAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})} · {row.lessons} {row.lessons===1?'lesson':'lessons'}{row.shared?' · shared':''}</span>
        {row.revisionId===path.revisionId?<strong>Current</strong>:<button type="button" className="text-link" disabled={busy} onClick={()=>restore(row.revisionId)}>Use this version again<span className="sr-only"> (version {row.revisionNumber})</span></button>}</li>)}</ul>
      <div className="my-path-delete"><button type="button" className="text-link danger-link" disabled={busy} onClick={destroy}><Trash2 size={15} aria-hidden="true"/>Delete this path</button></div></section>}
  </div>;
}
