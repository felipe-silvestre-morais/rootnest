'use client';
import {useEffect,useSyncExternalStore} from 'react';
import {validateLesson,type LessonDocument} from '@/features/authoring/document';
import {Button} from '../ui/button';
const eventName='entrello-draft-change';
function subscribe(callback:()=>void){window.addEventListener(eventName,callback);window.addEventListener('storage',callback);return()=>{window.removeEventListener(eventName,callback);window.removeEventListener('storage',callback);};}
function notify(){window.dispatchEvent(new Event(eventName));}
export function forgetDraft(key:string){try{sessionStorage.removeItem(key);notify();}catch{/* Storage can be disabled; the saved server draft is authoritative. */}}
export function clearStudioDrafts(){try{for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith('entrello:lesson-draft:')||key?.startsWith('entrello:path-draft:'))sessionStorage.removeItem(key);}notify();}catch{}}
export function DraftRecovery({storageKey,document,editVersion,dirty,onRestore}:{storageKey:string;document:LessonDocument;editVersion:number;dirty:boolean;onRestore:(document:LessonDocument,editVersion:number)=>void}){
  const raw=useSyncExternalStore(subscribe,()=>{try{return sessionStorage.getItem(storageKey);}catch{return null;}},()=>null);
  useEffect(()=>{if(dirty){try{sessionStorage.setItem(storageKey,JSON.stringify({document,editVersion}));notify();}catch{/* Native navigation warning remains available if recovery storage is full. */}}},[storageKey,document,editVersion,dirty]);
  let recovery:{document:LessonDocument;editVersion:number}|null=null;
  if(raw&&raw.length<=128*1024){try{const value=JSON.parse(raw);validateLesson(value.document,true);if(Number.isInteger(value.editVersion)&&value.editVersion>=0)recovery=value;}catch{}}
  if(dirty||!recovery||JSON.stringify(recovery.document)===JSON.stringify(document))return null;
  const restored=recovery;
  return <section className="form-notice draft-recovery" aria-label="Unsaved draft recovery"><p>Unsaved changes were found in this browser tab. Restore them to continue where you left off.{recovery.editVersion!==editVersion?' A newer version was saved, so your restored edits may need merging.':''}</p><div><Button type="button" variant="secondary" onClick={()=>onRestore(restored.document,restored.editVersion)}>Restore unsaved changes</Button><button type="button" className="text-link" onClick={()=>forgetDraft(storageKey)}>Discard unsaved changes</button></div></section>;
}
