'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {ChevronRight,Plus} from 'lucide-react';
import type {AdminSubject,Suggestion} from '@/server/subjects/service';
import {suggestionLabels} from '@/features/subjects/suggestions';
import {Button,ButtonLink} from '../ui/button';
import {SubjectArt} from '../discovery-choices';
import {IllustrationPicker} from './illustration-picker';
import {artFor,illustrations,type ArtKey} from '@/features/subjects/illustrations';

async function post(body:object){const response=await fetch('/api/admin/subjects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.message);return data;}
function useAction(){
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  async function run(work:()=>Promise<string>){setBusy(true);setError('');setMessage('');try{setMessage(await work());router.refresh();}catch(problem){setError(problem instanceof Error?problem.message:'That did not work. Please try again.');}finally{setBusy(false);}}
  return {busy,message,error,run};
}
const feedback=(action:ReturnType<typeof useAction>)=><>{action.error&&<p role="alert" className="form-error">{action.error}</p>}{action.message&&<p role="status" className="form-notice">{action.message}</p>}</>;
const lessonsLabel=(n:number)=>n?`${n} published ${n===1?'lesson':'lessons'}`:'Not in Explore yet';

// A suggestion stays compact: add it (on its own page), link it to a subject that exists, or decline.
function SuggestionCard({item,subjects}:{item:Suggestion;subjects:AdminSubject[]}){
  const action=useAction(),[note,setNote]=useState(''),match=subjects.find(subject=>subject.name.toLowerCase()===item.name.toLowerCase()),field=`suggestion-${item.id}`;
  return <li className="suggestion-card"><div><h3>{item.name}</h3><p className="studio-lesson-meta">Suggested {new Date(item.createdAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})} by a parent</p>
      {item.note&&<p className="report-details"><strong>Their idea:</strong> {item.note}</p>}</div>
    <div className="button-row">{match?<Button type="button" disabled={action.busy} onClick={()=>action.run(async()=>{const data=await post({action:'create',suggestionId:item.id,name:match.name,topic:'Getting started'});return `Linked to ${data.name}.`;})}>Link to {match.name}</Button>
      :<ButtonLink href={`/admin/subjects/new?suggestion=${item.id}`}>Add this subject</ButtonLink>}</div>
    <details className="decline-box"><summary>Not now</summary><div className="inline-form"><div className="form-field"><label htmlFor={`${field}-note`}>Note to the parent <span className="optional">(optional)</span></label><input id={`${field}-note`} maxLength={500} value={note} onChange={event=>setNote(event.target.value)}/></div>
      <Button type="button" variant="secondary" disabled={action.busy} onClick={()=>action.run(async()=>{await post({action:'decline',suggestionId:item.id,note});return 'Suggestion declined.';})}>Decline suggestion</Button></div></details>{feedback(action)}</li>;
}
// The main page: suggestions waiting, then one small card per subject.
export function SubjectsOverview({subjects,suggestions}:{subjects:AdminSubject[];suggestions:Suggestion[]}){
  const open=suggestions.filter(item=>item.status==='open'),decided=suggestions.filter(item=>item.status!=='open');
  return <>
    <section className="studio-section subject-suggestions" aria-labelledby="suggestions-title"><h2 id="suggestions-title">Suggestions from parents{open.length?<span className="admin-badge">{open.length} waiting</span>:null}</h2>
      {open.length?<ul className="subject-suggestion-list">{open.map(item=><SuggestionCard key={item.id} item={item} subjects={subjects}/>)}</ul>:<p className="studio-help">No suggestions are waiting.</p>}
      {decided.length>0&&<details className="plan-history"><summary>Decided suggestions ({decided.length})</summary><ul>{decided.map(item=><li key={item.id}>{item.name} · {suggestionLabels[item.status]}{item.subjectName?` as ${item.subjectName}`:''}{item.decisionNote?` · “${item.decisionNote}”`:''}</li>)}</ul></details>}
    </section>
    <section aria-labelledby="subjects-title"><div className="subjects-heading"><h2 id="subjects-title">Subjects ({subjects.length})</h2><ButtonLink href="/admin/subjects/new"><Plus size={16} aria-hidden="true"/>Add a subject</ButtonLink></div>
      <ul className="subject-card-grid">{subjects.map(subject=><li key={subject.id}><Link className="subject-card" href={`/admin/subjects/${subject.id}`}><span className="subject-card-art" aria-hidden="true"><SubjectArt subject={subject.icon}/></span>
        <span className="subject-card-copy"><strong>{subject.name}</strong><span>{lessonsLabel(subject.published)} · {subject.topics.length} {subject.topics.length===1?'topic':'topics'}</span></span><ChevronRight size={18} aria-hidden="true"/></Link></li>)}</ul>
    </section>
  </>;
}
// A new subject, optionally from a parent's suggestion; opens the subject's page afterwards.
export function NewSubjectForm({suggestion}:{suggestion:Suggestion|null}){
  const router=useRouter(),action=useAction(),[name,setName]=useState(suggestion?.name??''),[description,setDescription]=useState(''),[topic,setTopic]=useState('Getting started'),[icon,setIcon]=useState<ArtKey|null>(null);
  const submit=(event:React.FormEvent)=>{event.preventDefault();void action.run(async()=>{const data=await post({action:'create',name,description,topic,icon:icon??artFor(name),suggestionId:suggestion?.id});router.push(`/admin/subjects/${data.subjectId}?added=1`);return `${data.name} is added.`;});};
  return <form className="studio-section" onSubmit={submit}><fieldset disabled={action.busy} className="subject-decision"><legend className="sr-only">New subject</legend>
    {suggestion&&<p className="form-notice">From a parent’s suggestion{suggestion.note?`: “${suggestion.note}”`:'.'} They will see that it was added.</p>}
    <div className="inline-form"><div className="form-field"><label htmlFor="subject-name">Subject name</label><input id="subject-name" required minLength={2} maxLength={60} value={name} onChange={event=>setName(event.target.value)}/></div>
      <div className="form-field"><label htmlFor="subject-topic">First topic</label><input id="subject-topic" required minLength={2} maxLength={60} value={topic} onChange={event=>setTopic(event.target.value)}/><p className="field-help">Lessons need a topic. Add more topics afterwards.</p></div></div>
    <div className="form-field"><label htmlFor="subject-description">Short description <span className="optional">(optional)</span></label><input id="subject-description" maxLength={300} value={description} onChange={event=>setDescription(event.target.value)}/></div>
    <IllustrationPicker name="new-subject-icon" value={icon??artFor(name)} onChange={setIcon}/>
    <div className="button-row"><Button type="submit"><Plus size={16} aria-hidden="true"/>Add subject</Button><Link className="text-link" href="/admin/subjects">Cancel</Link></div></fieldset>{feedback(action)}</form>;
}
// One subject: its details, illustration and topics.
export function SubjectManager({subject}:{subject:AdminSubject}){
  const details=useAction(),art=useAction(),topics=useAction(),[name,setName]=useState(subject.name),[description,setDescription]=useState(subject.description),[icon,setIcon]=useState<ArtKey>(subject.icon),[title,setTitle]=useState('');
  return <div className="subject-manager">
    <section className="studio-section" aria-labelledby="details-title"><h2 id="details-title">Details</h2>
      <form onSubmit={event=>{event.preventDefault();void details.run(async()=>{await post({action:'update',subjectId:subject.id,name,description});return 'Details saved.';});}}><fieldset disabled={details.busy} className="subject-decision"><legend className="sr-only">Subject details</legend>
        <div className="form-field"><label htmlFor="subject-name">Subject name</label><input id="subject-name" required minLength={2} maxLength={60} value={name} onChange={event=>setName(event.target.value)}/></div>
        <div className="form-field"><label htmlFor="subject-description">Short description <span className="optional">(optional)</span></label><input id="subject-description" maxLength={300} value={description} onChange={event=>setDescription(event.target.value)}/></div>
        <div className="button-row"><Button type="submit" variant="secondary" disabled={name===subject.name&&description===subject.description}>Save details</Button></div></fieldset></form>{feedback(details)}</section>
    <section className="studio-section" aria-labelledby="topics-title"><h2 id="topics-title">Topics ({subject.topics.length})</h2><p className="studio-help">Lessons belong to one topic. Families can filter by topic in Explore once it has published lessons.</p>
      {subject.topics.length>0&&<ul className="topic-list">{subject.topics.map(item=><li key={item.id}><span>{item.title}</span><span className="chip-count">{item.lessons} published</span></li>)}</ul>}
      <form className="inline-form" onSubmit={event=>{event.preventDefault();void topics.run(async()=>{await post({action:'topic',subjectId:subject.id,title});setTitle('');return `Topic added to ${subject.name}.`;});}}>
        <div className="form-field"><label htmlFor="new-topic">New topic</label><input id="new-topic" required minLength={2} maxLength={60} value={title} onChange={event=>setTitle(event.target.value)}/></div>
        <Button type="submit" variant="secondary" disabled={topics.busy}><Plus size={16} aria-hidden="true"/>Add topic</Button></form>{feedback(topics)}</section>
    <section className="studio-section" aria-labelledby="art-title"><h2 id="art-title">Illustration</h2><p className="studio-help">Shown on the Explore subject tiles and on lesson and path cards.</p>
      <IllustrationPicker name="subject-icon" value={icon} onChange={setIcon} legend={`Illustration for ${subject.name}`}/>
      <div className="button-row"><Button type="button" variant="secondary" disabled={art.busy||icon===subject.icon} onClick={()=>art.run(async()=>{await post({action:'icon',subjectId:subject.id,icon});return `${subject.name} now uses “${illustrations[icon]}”.`;})}>Save illustration</Button></div>{feedback(art)}</section>
  </div>;
}
