'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {CircleAlert,CircleCheck,Sparkles,X} from 'lucide-react';
import {authClient} from '@/lib/auth-client';
import type {AiActivityItem} from '@/server/ai/service';

// On every page, for administrators: a small chip while their AI requests run, and a notice when one finishes, so
// they can leave the "Creating your lesson" page and carry on elsewhere. Requests seen running are remembered for the
// tab (sessionStorage), so a notice also appears after a reload or on a page opened later in the same tab.
const WATCH='entrello-ai-watch',FAST=4000,SLOW=20000;
const verbs:Record<string,string>={lesson:'Creating',upload:'Creating',path:'Planning',page_edit:'Redrawing',details_refresh:'Refreshing'};
const capital=(text:string)=>text.charAt(0).toUpperCase()+text.slice(1);
function readWatch():string[]{try{const value=JSON.parse(sessionStorage.getItem(WATCH)??'[]');return Array.isArray(value)?value.filter(item=>typeof item==='string'):[];}catch{return [];}}
function writeWatch(ids:string[]){try{sessionStorage.setItem(WATCH,JSON.stringify(ids));}catch{}}
// The page that already shows this request's progress or result, where a chip or notice would only repeat it.
const ownPage=(item:AiActivityItem,path:string)=>path===item.href||path===`/admin/lessons/creating/${item.id}`||path===`/admin/paths/creating/${item.id}`;
function finishedText(item:AiActivityItem){
  if(item.status!=='ready_for_review') return `${capital(item.label)} was not finished.`;
  return item.kind==='details_refresh'?`New ${item.label} are ready.`:item.kind==='page_edit'?`The new ${item.label} is ready.`:`${capital(item.label)} is ready.`;
}

export function AiActivity(){
  const {data:session}=authClient.useSession(),actor=session?.user.id,pathname=usePathname();
  const [admin,setAdmin]=useState<string|null>(null),[running,setRunning]=useState<AiActivityItem[]>([]),[notices,setNotices]=useState<AiActivityItem[]>([]);
  // Set before the polling effect below runs, so a check always knows the current page.
  const path=useRef(pathname);
  useEffect(()=>{path.current=pathname;},[pathname]);
  useEffect(()=>{
    if(!actor) return;
    const controller=new AbortController();
    void fetch('/api/account/role',{cache:'no-store',signal:controller.signal}).then(async response=>{if(response.ok&&(await response.json()).role==='admin')setAdmin(actor);}).catch(()=>{});
    return()=>controller.abort();
  },[actor]);
  const on=!!actor&&admin===actor;
  const check=useCallback(async()=>{
    const response=await fetch('/api/admin/ai/activity',{cache:'no-store'}).catch(()=>null);
    if(!response?.ok) return null;
    const items=((await response.json()).items??[]) as AiActivityItem[];
    const watched=new Set(readWatch()),finished:AiActivityItem[]=[];
    for(const item of items){if(item.active)watched.add(item.id);else if(watched.has(item.id)){watched.delete(item.id);if(!ownPage(item,path.current))finished.push(item);}}
    for(const id of watched)if(!items.some(item=>item.id===id))watched.delete(id);
    writeWatch([...watched]);
    setRunning(items.filter(item=>item.active));
    if(finished.length){
      setNotices(current=>[...finished,...current.filter(item=>!finished.some(next=>next.id===item.id))].slice(0,3));
      if(document.hidden&&!document.title.startsWith('● ')) document.title=`● ${document.title}`;
    }
    return items.some(item=>item.active);
  },[]);
  // Fast while something runs, slow otherwise; again whenever the admin moves to another page.
  useEffect(()=>{
    if(!on) return;
    let timer:ReturnType<typeof setTimeout>,stopped=false;
    const loop=async()=>{const busy=await check();if(!stopped)timer=setTimeout(loop,busy?FAST:SLOW);};
    void loop();
    return()=>{stopped=true;clearTimeout(timer);};
  },[on,pathname,check]);
  useEffect(()=>{
    const seen=()=>{if(!document.hidden&&document.title.startsWith('● '))document.title=document.title.slice(2);};
    document.addEventListener('visibilitychange',seen);return()=>document.removeEventListener('visibilitychange',seen);
  },[]);
  if(!on) return null;
  const chips=running.filter(item=>!ownPage(item,pathname));
  const dismiss=(id:string)=>setNotices(current=>current.filter(item=>item.id!==id));
  return <div className="ai-activity" role="status" aria-live="polite">
    {notices.map(item=>{const ok=item.status==='ready_for_review';return <div key={item.id} className={`ai-activity-notice${ok?' is-ready':' is-problem'}`}>
      <span className="ai-activity-icon" aria-hidden="true">{ok?<CircleCheck size={20}/>:<CircleAlert size={20}/>}</span>
      <p>{finishedText(item)}</p>
      <Link className="button button-primary ai-activity-open" href={item.href} onClick={()=>dismiss(item.id)}>{ok?item.kind==='page_edit'||item.kind==='details_refresh'?'Open the lesson':item.kind==='path'?'Open the path':'Open draft':'See what happened'}</Link>
      <button type="button" className="ai-activity-close" aria-label="Dismiss" onClick={()=>dismiss(item.id)}><X size={16} aria-hidden="true"/></button>
    </div>;})}
    {chips.length>0&&<Link className="ai-activity-chip" href={chips[0].href}><Sparkles size={16} aria-hidden="true" className="ai-activity-spark"/><span>{verbs[chips[0].kind]??'Creating'} {chips[0].label}…{chips.length>1?` and ${chips.length-1} more`:''}</span></Link>}
  </div>;
}
