'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Eye,Sparkles} from 'lucide-react';
import {fillPrompt,lessonCountText,lessonCounts,noDetails} from '@/features/ai/input';
import {sanitizePrompt} from '@/features/ai/sanitize';
import {Button} from '../ui/button';
import {AgeFields,SubjectTopicFields,defaultSubject,findTopic,subjectsOf,type Topic} from '../studio/lesson-basics';
// The main way to start a path: AI plans the lessons, and each one is generated later from the path.
export function AiPathForm({topics,unavailable,template}:{topics:Topic[];unavailable:string|null;template:string}){
  const router=useRouter();
  const [subjectId,setSubjectId]=useState(defaultSubject(topics)),[topic,setTopic]=useState(''),[age,setAge]=useState({min:3,max:13}),[count,setCount]=useState(0),[goal,setGoal]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');
    const match=findTopic(topics,subjectId,topic);
    try{const response=await fetch('/api/admin/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'path',...(match?{topicId:match.id}:{subjectId,newTopic:topic}),ageMin:age.min,ageMax:age.max,...(count?{lessonCount:count}:{}),goal})});const result=await response.json();if(!response.ok)throw new Error(result.message);router.push(`/admin/paths/creating/${result.id}`);}
    catch(problem){setError(problem instanceof Error?problem.message:'The path could not be started. Please try again.');setBusy(false);}
  }
  const fullPrompt=fillPrompt(template,{subject:subjectsOf(topics).find(([id])=>id===subjectId)?.[1]??'(choose a subject)',topic:topic.trim()||'(choose a topic)',ageMin:String(age.min),ageMax:String(age.max),lessonCount:lessonCountText(count||undefined),prompt:sanitizePrompt(goal)||noDetails});
  return <section className="studio-section ai-create" aria-labelledby="ai-path-title"><h2 id="ai-path-title">Tell us about the path</h2><p className="studio-help">AI plans the lessons in order, each with a title and description, plus the path&apos;s title, summary, learning goal, before you begin and tags. You then generate each lesson from the path when you&apos;re ready.</p>
    {unavailable&&<p className="form-notice">{unavailable}</p>}{error&&<p className="form-error" role="alert">{error}</p>}
    <form onSubmit={submit}><fieldset disabled={busy||!!unavailable}><legend className="sr-only">Learning path request</legend><p className="required-note">Fields marked * are required.</p><div className="studio-fields">
      <SubjectTopicFields prefix="ai-path" topics={topics} subjectId={subjectId} topic={topic} canAddTopic onSubject={id=>{setSubjectId(id);setTopic('');}} onTopic={setTopic}/>
      <AgeFields prefix="ai-path" value={age} onChange={setAge}/>
      <div className="form-field is-required"><label htmlFor="ai-path-count">Number of lessons</label><select id="ai-path-count" required value={count} onChange={event=>setCount(Number(event.target.value))}><option value={0}>Let AI decide ({lessonCounts[0]}–{lessonCounts[1]})</option>{Array.from({length:lessonCounts[1]-lessonCounts[0]+1},(_,i)=>i+lessonCounts[0]).map(value=><option key={value} value={value}>{value} lesson{value>1?'s':''}</option>)}</select></div>
      <div className="form-field studio-wide"><label htmlFor="ai-path-prompt">More details</label><textarea id="ai-path-prompt" value={goal} maxLength={2000} rows={6} onChange={event=>setGoal(event.target.value)} placeholder="Tell us more about the path, like: From counting to ten up to simple adding, with lots of hands-on play."/><p className="field-help">Optional. Describe the path, not the child. Names and contact details are refused.</p></div>
    </div><details className="ai-full-prompt"><summary><Eye size={16} aria-hidden="true"/>See the full prompt</summary><div className="ai-full-prompt-text">{fullPrompt}</div><p className="field-help">Sent to the AI with Entrello&apos;s safety rules. <Link className="text-link" href="/admin/ai#path-template">Edit this template</Link></p></details><div className="ai-create-actions"><Button type="submit"><Sparkles size={17} aria-hidden="true"/>{busy?'Starting…':'Plan the path'}</Button></div></fieldset></form>
    <p className="ai-create-manual">Prefer to build it yourself? <Link className="text-link" href="/admin/paths/new?manual=1">Build it by hand</Link></p>
  </section>;
}
