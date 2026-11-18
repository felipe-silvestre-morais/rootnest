'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CalendarPlus,CircleCheck,Trash2,Undo2} from 'lucide-react';
import {defaultTime,nextUp,whenLabel} from '@/features/plans/calendar';
import type {MyPlan,PlanEntry} from '@/server/plans/service';
import type {Assignment} from '@/server/plans/progress';
import {ItemPanel,PathPanel,PickDay,PickPathDays} from './plan-dialogs';
import {PlanCalendar} from './plan-calendar';
import {PlanCard,PlanShelf,type ShelfItem} from './plan-shelf';
import {calendarItems,lessonHref,useToday,type CalendarItem} from './plan-time';
import {confirmAction} from '@/components/ui/confirm';

type Last={kind:'removed';entryKind:'lesson'|'path';revisionId:string;position:number;title:string}|{kind:'done';assignmentId:string;title:string}|{kind:'moved';assignmentId:string;title:string;at:string|null};
type Dragged={type:'item';item:CalendarItem}|{type:'shelf';item:ShelfItem}|{type:'path';entry:PlanEntry};
type Dialog={type:'item';id:string}|{type:'path';id:string}|{type:'day';item:ShelfItem}|{type:'days';title:string;count:number;start?:string;entry?:PlanEntry;item?:ShelfItem};
const pathTodo=(entry:PlanEntry)=>entry.assignments.filter(item=>!item.retired&&!item.done&&item.state!=='unavailable').length;
const lessonsIn=(item:ShelfItem)=>item.kind==='path'?item.path.items.length:1;
const ages=(entry:PlanEntry)=>entry.ageMin===null?'':`Ages ${entry.ageMin}–${entry.ageMax}, `;

// One calendar for the account. Every change goes through /api/plan and reloads the plan.
export function PlanBoard({initial,shelf,serverToday}:{initial:MyPlan;shelf:ShelfItem[];serverToday:string}){
  const today=useToday(serverToday),[plan,setPlan]=useState(initial),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[last,setLast]=useState<Last|null>(null),[dialog,setDialog]=useState<Dialog|null>(null),dragged=useRef<Dragged|null>(null),board=useRef<HTMLDivElement>(null),notice=useRef<HTMLParagraphElement>(null),hadDialog=useRef(false);
  // The button that opened a dialog may be gone when it closes, so keep the reader's place.
  useEffect(()=>{if(hadDialog.current&&!dialog&&!board.current?.contains(document.activeElement))notice.current?.focus({preventScroll:true});hadDialog.current=!!dialog;},[dialog]);
  const items=calendarItems(plan.entries),next=nextUp(items,today),waiting=plan.entries.filter(entry=>entry.kind==='lesson'&&entry.assignments.some(item=>!item.retired&&!item.scheduledFor&&!item.done)),paths=plan.entries.filter(entry=>entry.kind==='path');
  const planned=new Set(plan.entries.map(entry=>entry.identityId)),ready=shelf.filter(item=>!planned.has(item.identityId));
  const open=dialog?.type==='item'?items.find(item=>item.id===dialog.id)??null:null,openPath=dialog?.type==='path'?paths.find(entry=>entry.id===dialog.id)??null:null;
  async function call(body:object){const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.message);return data;}
  async function reload(){const response=await fetch('/api/plan',{cache:'no-store'});if(response.ok)setPlan(await response.json());}
  async function run(work:()=>Promise<string>,keep=false){setBusy(true);setError('');if(!keep)setLast(null);try{setStatus(await work());}catch(error){setError(error instanceof Error?error.message:'Could not change My Plan. Please try again.');}finally{setBusy(false);}}
  const place=(item:Assignment&{title:string},at:string|null)=>run(async()=>{await call({action:'schedule',assignmentId:item.id,at});await reload();setDialog(null);setLast({kind:'moved',assignmentId:item.id,title:item.title,at:item.scheduledFor});return at?`“${item.title}” is on ${whenLabel(at,today)}.`.replace(/on (Today|Tomorrow)/,(_,day)=>day.toLowerCase()):`Removed “${item.title}” from the calendar. It stays in My Plan.`;},true);
  const addLesson=(item:ShelfItem,at:string)=>run(async()=>{await call({action:'add',kind:'lesson',revisionId:item.revisionId,at});await reload();setDialog(null);return `“${item.title}” is on ${whenLabel(at,today)}.`.replace(/on (Today|Tomorrow)/,(_,day)=>day.toLowerCase());});
  const fillPath=(target:Extract<Dialog,{type:'days'}>,input:{start:string;weekdays:number[];time:string})=>run(async()=>{const entryId=target.entry?.id??(await call({action:'add',kind:'path',revisionId:target.item!.revisionId})).id;await call({action:'schedule-path',entryId,...input});await reload();setDialog(null);return `“${target.title}” is on the calendar.`;});
  const remove=async(entry:PlanEntry)=>{if(entry.done>0&&!(await confirmAction({title:`Remove “${entry.title}”?`,message:`Its progress (${entry.done} done) will be deleted too.`,confirmLabel:'Remove',danger:true})))return;
    void run(async()=>{const data=await call({action:'remove',entryId:entry.id});await reload();setDialog(null);setLast({kind:'removed',entryKind:data.kind,revisionId:data.revisionId,position:data.position,title:data.title});return `Removed “${entry.title}” from My Plan.`;},true);};
  const done=(item:CalendarItem)=>run(async()=>{await call({action:'done',assignmentId:item.id});await reload();setLast({kind:'done',assignmentId:item.id,title:item.title});return `Marked “${item.title}” as done.`;},true);
  const again=(item:CalendarItem)=>run(async()=>{await call({action:'again',assignmentId:item.id});await reload();return `“${item.title}” is ready to do again. Its history is kept.`;});
  const undo=()=>last&&run(async()=>{
    if(last.kind==='done'){await call({action:'undo-done',assignmentId:last.assignmentId});await reload();return `“${last.title}” is no longer marked done.`;}
    if(last.kind==='moved'){await call({action:'schedule',assignmentId:last.assignmentId,at:last.at});await reload();return `“${last.title}” is back where it was.`;}
    await call({action:'add',undo:true,kind:last.entryKind,revisionId:last.revisionId,position:last.position});await reload();return `“${last.title}” is back in My Plan.`;});
  // Dropping on a day keeps an item's clock time, or starts from the usual one.
  function drop(day:string){const source=dragged.current;dragged.current=null;if(!source)return;
    if(source.type==='item'){const at=`${day}T${source.item.scheduledFor?.slice(11,16)??defaultTime}`;if(at!==source.item.scheduledFor)void place(source.item,at);return;}
    if(source.type==='path')return setDialog({type:'days',title:source.entry.title,count:pathTodo(source.entry),start:day,entry:source.entry});
    if(source.item.kind==='path')return setDialog({type:'days',title:source.item.title,count:lessonsIn(source.item),start:day,item:source.item});
    void addLesson(source.item,`${day}T${defaultTime}`);}
  const pick=(item:ShelfItem)=>setDialog(item.kind==='path'?{type:'days',title:item.title,count:lessonsIn(item),item}:{type:'day',item});
  const lessonEntry=(item:CalendarItem)=>plan.entries.find(entry=>entry.kind==='lesson'&&entry.id===item.entryId);
  const totals=items.filter(item=>item.done).length;

  return <div className="plan-board" ref={board}>
    <section className={`up-next${next?'':' is-empty'}`} aria-labelledby="up-next-title"><div className="up-next-copy"><h2 id="up-next-title">Up next</h2>
      {next?<><p className="up-next-title">{next.title}</p><p className="up-next-when"><CalendarDays size={16} aria-hidden="true"/>{next.scheduledFor?whenLabel(next.scheduledFor,today):'Not on the calendar yet'}, about {next.minutes} min</p></>
      :<p className="up-next-title">{items.length?'Nothing else is planned yet.':'Your calendar is ready.'}</p>}
      {items.length>0&&<p className="up-next-progress">{totals} of {items.length} lessons done</p>}</div>
      <div className="button-row">{next?<><Link className="button button-primary" href={lessonHref(next)}>Start<span className="sr-only"> “{next.title}”</span></Link>{next.scheduledFor?<button type="button" className="button button-secondary" disabled={busy} onClick={()=>done(next)}><CircleCheck size={16} aria-hidden="true"/>Mark done<span className="sr-only"> “{next.title}”</span></button>:<button type="button" className="button button-secondary" onClick={()=>setDialog({type:'item',id:next.id})}><CalendarPlus size={16} aria-hidden="true"/>Pick a day<span className="sr-only"> for “{next.title}”</span></button>}</>:<Link className="button button-primary" href="/explore">Explore lessons</Link>}</div></section>
    <p role="status" ref={notice} tabIndex={-1} className={status?'form-notice plan-notice':'sr-only plan-notice'}>{status}{last&&<> <button type="button" className="text-link" disabled={busy} onClick={undo}><Undo2 size={15} aria-hidden="true"/>Undo</button></>}</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    <PlanCalendar today={today} items={items} onOpen={item=>setDialog({type:'item',id:item.id})} onDragItem={item=>{dragged.current={type:'item',item};}} onDrop={drop}/>
    <PlanShelf plannedCount={waiting.length+paths.length} items={ready} onPick={pick} onDrag={item=>{dragged.current={type:'shelf',item};}} planned={<>
      {waiting.map(entry=>{const item=items.find(row=>row.entryId===entry.id);return <PlanCard key={entry.id} kind="lesson" premium={entry.premium} title={entry.title} href={item&&item.state!=='unavailable'?lessonHref(item):undefined} revisionId={entry.state==='unavailable'?undefined:entry.revisionId} lines={<small>{ages(entry)}{entry.minutes} min</small>} onDrag={item?event=>{event.dataTransfer.setData('text/plain',entry.title);dragged.current={type:'item',item};}:undefined}>
        {item&&<button type="button" className="button button-secondary plan-pick" onClick={()=>setDialog({type:'item',id:item.id})}><CalendarPlus size={15} aria-hidden="true"/>Pick a day<span className="sr-only"> for “{entry.title}”</span></button>}<button type="button" className="text-link" disabled={busy} onClick={()=>remove(entry)}><Trash2 size={15} aria-hidden="true"/>Remove<span className="sr-only"> “{entry.title}”</span></button></PlanCard>;})}
      {paths.map(entry=>{const history=entry.assignments.filter(item=>item.retired).length,dated=entry.assignments.filter(item=>!item.retired&&item.scheduledFor).length,first=entry.assignments.find(item=>!item.retired&&item.state!=='unavailable');return <PlanCard key={entry.id} kind="path" premium={entry.premium} title={entry.title} href={entry.state==='unavailable'?undefined:entry.own?`/my-paths/${entry.identityId}`:`/path-revisions/${entry.revisionId}`} revisionId={first?.revisionId} lines={<><small>{entry.done} of {entry.total} done, {dated} on the calendar</small>{entry.state==='retired'&&<small className="availability-label">Retired from Explore, still in My Plan</small>}{entry.state==='unavailable'&&<small className="availability-label">No longer available</small>}</>} onDrag={event=>{event.dataTransfer.setData('text/plain',entry.title);dragged.current={type:'path',entry};}}>
        {pathTodo(entry)>0&&<button type="button" className="button button-secondary plan-pick" onClick={()=>setDialog({type:'days',title:entry.title,count:pathTodo(entry),entry})}><CalendarPlus size={15} aria-hidden="true"/>Pick days<span className="sr-only"> for “{entry.title}”</span></button>}{history>0&&<button type="button" className="text-link" onClick={()=>setDialog({type:'path',id:entry.id})}>{`Earlier lessons (${history})`}<span className="sr-only"> for “{entry.title}”</span></button>}<button type="button" className="text-link" disabled={busy} onClick={()=>remove(entry)}><Trash2 size={15} aria-hidden="true"/>Remove<span className="sr-only"> “{entry.title}”</span></button></PlanCard>;})}
    </>}/>
    {open&&<ItemPanel key={open.id} item={open} today={today} busy={busy} onDone={()=>done(open)} onAgain={()=>again(open)} onMove={at=>place(open,at)} onUnschedule={()=>place(open,null)} onRemove={lessonEntry(open)?()=>remove(lessonEntry(open)!):undefined} onClose={()=>setDialog(null)}/>}
    {openPath&&<PathPanel entry={openPath} onClose={()=>setDialog(null)}/>}
    {dialog?.type==='day'&&<PickDay title={dialog.item.title} today={today} busy={busy} onSave={at=>addLesson(dialog.item,at)} onClose={()=>setDialog(null)}/>}
    {dialog?.type==='days'&&<PickPathDays title={dialog.title} count={dialog.count} today={today} start={dialog.start} busy={busy} onSave={input=>fillPath(dialog,input)} onClose={()=>setDialog(null)}/>}
  </div>;
}
