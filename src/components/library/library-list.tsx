'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {BookOpen,CalendarCheck,CalendarPlus,Route,Trash2} from 'lucide-react';
import type {LibraryItem,ResourceKind} from '@/server/library/service';
import type {ShelfCards} from '@/server/library/shelves';
import {LessonCard} from '../lesson-card';
import {PathCard} from '../paths/path-card';
import {useLibrary} from './library-provider';
import {Shelf,ShelfCardMissing,ShelfEmpty} from './shelf';
import {confirmAction} from '@/components/ui/confirm';
import {GoPremium} from '@/components/premium/go-premium';
import {lockedFor} from '@/features/premium/locks';
export const resourceHref=(kind:string,revisionId:string)=>kind==='path'?`/path-revisions/${revisionId}`:`/lesson-revisions/${revisionId}`;
// premium: whether this parent has Premium; saved Premium items offer "Go Premium" instead of Add to plan.
export function LibraryList({items,cards,kind,inPlan,premium}:{items:LibraryItem[];cards:ShelfCards;kind:ResourceKind;inPlan:string[];premium:boolean}){
  const library=useLibrary(),router=useRouter(),[hidden,setHidden]=useState<string[]>([]),[planned,setPlanned]=useState(inPlan),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[query,setQuery]=useState('');
  async function remove(item:LibraryItem){if(item.state!=='available'&&!(await confirmAction({title:'Remove this from My Library?',message:'It is no longer available, so you may not be able to save it again.',confirmLabel:'Remove',danger:true})))return;const key=`${item.kind}:${item.id}`;setBusy(key);setError('');try{const response=await fetch('/api/library',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:item.kind,id:item.id})});if(!response.ok)throw new Error((await response.json()).message);setHidden([...hidden,key]);await library.reload();setNotice(`Removed “${item.title}” from your library.`);router.refresh();}catch(error){setError(error instanceof Error?error.message:'Could not remove this item.');}finally{setBusy('');}}
  async function addToPlan(item:LibraryItem){const key=`${item.kind}:${item.id}`;setBusy(key);setError('');try{const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'add',kind:item.kind,revisionId:item.revisionId})});if(!response.ok)throw new Error((await response.json()).message);setPlanned([...planned,key]);setNotice(`Added “${item.title}” to My Plan.`);}catch(error){setError(error instanceof Error?error.message:'Could not add this to My Plan.');}finally{setBusy('');}}
  const kept=items.filter(item=>!hidden.includes(`${item.kind}:${item.id}`)),shown=kept.filter(item=>item.kind===kind),visible=shown.filter(item=>item.title.toLowerCase().includes(query.toLowerCase()));
  function card(item:LibraryItem){
    const href=item.state==='unavailable'?undefined:resourceHref(item.kind,item.revisionId),path=cards.paths[item.revisionId],lesson=cards.lessons[item.revisionId];
    const footer=<div className="library-shelf-footer">{item.state==='retired'&&<p className="availability-label">Retired from Explore · still available in your library</p>}
      <div className="library-shelf-actions">{item.state!=='unavailable'&&lockedFor(item,premium)&&!planned.includes(`${item.kind}:${item.id}`)?<GoPremium where={item.kind==='path'?'path':'plan'} signedIn compact/>:item.state!=='unavailable'&&(planned.includes(`${item.kind}:${item.id}`)?<Link className="text-link" href="/plan"><CalendarCheck size={15} aria-hidden="true"/>In My Plan</Link>:<button type="button" className="text-link" aria-label={`Add ${item.title} to My Plan`} disabled={busy===`${item.kind}:${item.id}`} onClick={()=>addToPlan(item)}><CalendarPlus size={15} aria-hidden="true"/>Add to plan</button>)}<button type="button" className="text-link" aria-label={`Remove ${item.title} from library`} disabled={busy===`${item.kind}:${item.id}`} onClick={()=>remove(item)}><Trash2 size={15} aria-hidden="true"/>Remove</button></div></div>;
    if(item.kind==='lesson'&&lesson)return <LessonCard lesson={lesson} href={href}>{footer}</LessonCard>;
    if(item.kind==='path'&&path)return <PathCard path={path} href={href}>{footer}</PathCard>;
    return <ShelfCardMissing icon={item.kind==='path'?Route:BookOpen} title={item.title} href={href} text={item.state==='unavailable'?'Temporarily unavailable. It stays saved here, but cannot be opened.':`Ages ${item.ageMin}–${item.ageMax} · ${item.minutes} min`}>{footer}</ShelfCardMissing>;
  }
  const list=(entries:LibraryItem[],className:string)=><ul className={`${className} library-shelf-list`}>{entries.map(item=><li key={`${item.kind}:${item.id}`} className="library-shelf-item">{card(item)}</li>)}</ul>;
  const path=kind==='path',noun=path?'paths':'lessons';
  return <>{shown.length>0&&<div className="library-search form-field"><label htmlFor="library-search">Find something you saved</label><input id="library-search" type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={`Search your saved ${noun}`}/></div>}{notice&&<p role="status" className="form-notice">{notice}</p>}{error&&<p role="alert" className="form-error">{error}</p>}
    {!kept.length?<section className="library-empty"><BookOpen size={38} aria-hidden="true"/><h2>Make room for a little discovery</h2><p>Save lessons and learning paths while you explore. They will be waiting here.</p><Link className="button button-primary" href="/explore">Explore lessons</Link><Link className="text-link" href="/paths">Explore learning paths</Link></section>
    :<Shelf id={noun} title={path?'Learning paths':'Lessons'}>{visible.length?list(visible,path?'path-grid':'lesson-grid'):query?<ShelfEmpty icon={path?Route:BookOpen} title={`No saved ${noun} match`} text="Try another word." href={path?'/paths':'/explore'} label={path?'Explore learning paths':'Explore lessons'}/>:<ShelfEmpty icon={path?Route:BookOpen} title={`No saved ${noun} yet`} text={`Save a ${path?'learning path':'lesson'} from its page and it will appear here.`} href={path?'/paths':'/explore'} label={path?'Explore learning paths':'Explore lessons'}/>}</Shelf>}
  </>;
}
