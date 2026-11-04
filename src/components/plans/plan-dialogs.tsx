'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {CalendarX2,CircleCheck,RotateCcw,Trash2,X} from 'lucide-react';
import {defaultTime,pathDates,weekdayNames,weekdayOf,whenLabel,dayName} from '@/features/plans/calendar';
import type {Assignment} from '@/server/plans/progress';
import type {PlanEntry} from '@/server/plans/service';
import {Button} from '../ui/button';
import {lessonHref,type CalendarItem} from './plan-time';

const shortDate=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const times=(n:number)=>n===1?'once':n===2?'twice':`${n} times`;
// Words only: completion records what you did together, never mastery.
function doneLabel(item:Assignment){
  if(!item.done)return item.completions?`Done ${times(item.completions)} before`:null;
  return `Done · ${item.completions>1?`${times(item.completions)}, last on`:''} ${shortDate(item.lastCompletedAt!)}`.replace(/\s+/g,' ');
}
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();},[]);
  return <dialog ref={ref} className="plan-dialog" aria-label={title} onClose={onClose} onClick={event=>{if(event.target===ref.current)onClose();}}><div className="plan-dialog-body"><div className="plan-dialog-heading"><h2>{title}</h2><button type="button" className="plan-dialog-close" aria-label="Close" onClick={onClose}><X size={20}/></button></div>{children}</div></dialog>;
}
function DayFields({day,time,setDay,setTime,dayLabel='Day'}:{day:string;time:string;setDay:(value:string)=>void;setTime:(value:string)=>void;dayLabel?:string}){
  return <div className="plan-dialog-fields"><div className="form-field"><label htmlFor="plan-day">{dayLabel}</label><input id="plan-day" type="date" required value={day} onChange={event=>setDay(event.target.value)}/></div><div className="form-field"><label htmlFor="plan-time">Time</label><input id="plan-time" type="time" required value={time} onChange={event=>setTime(event.target.value)}/></div></div>;
}
// A lesson: pick its day and time.
export function PickDay({title,today,initial,busy,onSave,onClose}:{title:string;today:string;initial?:string|null;busy:boolean;onSave:(at:string)=>void;onClose:()=>void}){
  const [day,setDay]=useState(initial?.slice(0,10)??today),[time,setTime]=useState(initial?.slice(11,16)??defaultTime);
  return <Modal title={`Pick a day for “${title}”`} onClose={onClose}><form onSubmit={event=>{event.preventDefault();onSave(`${day}T${time}`);}}><DayFields day={day} time={time} setDay={setDay} setTime={setTime}/><div className="button-row"><Button type="submit" disabled={busy||!day||!time}>Add to calendar</Button></div></form></Modal>;
}
// A learning path: a start date and the weekdays it fills, in order.
export function PickPathDays({title,count,today,start,busy,onSave,onClose}:{title:string;count:number;today:string;start?:string;busy:boolean;onSave:(input:{start:string;weekdays:number[];time:string})=>void;onClose:()=>void}){
  const [day,setDay]=useState(start??today),[time,setTime]=useState(defaultTime),[weekdays,setWeekdays]=useState<number[]>([weekdayOf(start??today)]);
  const dates=day&&time&&weekdays.length&&count?pathDates(count,{start:day,weekdays,time}):[];
  return <Modal title={`Pick days for “${title}”`} onClose={onClose}><form onSubmit={event=>{event.preventDefault();onSave({start:day,weekdays,time});}}><DayFields day={day} time={time} setDay={setDay} setTime={setTime} dayLabel="Start date"/>
    <fieldset className="plan-weekdays"><legend>Which days?</legend><div>{weekdayNames.map((name,index)=><label key={name}><input type="checkbox" checked={weekdays.includes(index)} onChange={event=>setWeekdays(event.target.checked?[...weekdays,index]:weekdays.filter(value=>value!==index))}/><span title={name}><span aria-hidden="true">{name.slice(0,3)}</span><span className="sr-only">{name}</span></span></label>)}</div></fieldset>
    <p className="field-help">{dates.length?`${count} ${count===1?'lesson':'lessons'}, from ${dayName(dates[0].slice(0,10))} to ${dayName(dates.at(-1)!.slice(0,10))}. You can move each one afterwards.`:count?'Choose at least one day of the week.':'Every lesson in this path is already done.'}</p>
    <div className="button-row"><Button type="submit" disabled={busy||!dates.length}>Add to calendar</Button></div></form></Modal>;
}
// The detail a small path card has no room for: lessons no longer in the path.
export function PathPanel({entry,onClose}:{entry:PlanEntry;onClose:()=>void}){
  const history=entry.assignments.filter(item=>item.retired);
  return <Modal title={entry.title} onClose={onClose}><p className="plan-dialog-when">{entry.done} of {entry.total} done</p>
    {history.length>0&&<details className="plan-history"><summary>Earlier lessons from this path ({history.length})</summary><ul>{history.map(item=><li key={item.id}>{item.title}: no longer in this path</li>)}</ul></details>}
  </Modal>;
}
// One lesson on the calendar: start it, finish it, or move it.
export function ItemPanel({item,today,busy,onDone,onAgain,onMove,onUnschedule,onRemove,onClose}:{item:CalendarItem;today:string;busy:boolean;onDone:()=>void;onAgain:()=>void;onMove:(at:string)=>void;onUnschedule:()=>void;onRemove?:()=>void;onClose:()=>void}){
  const [day,setDay]=useState(item.scheduledFor?.slice(0,10)??today),[time,setTime]=useState(item.scheduledFor?.slice(11,16)??defaultTime),label=doneLabel(item),past=!item.done&&!!item.scheduledFor&&item.scheduledFor.slice(0,10)<today;
  return <Modal title={item.title} onClose={onClose}>
    <p className="plan-dialog-when">{item.scheduledFor?whenLabel(item.scheduledFor,today):'Not on the calendar yet'}, about {item.minutes} min{item.from?`, from “${item.from}”`:''}</p>
    {past&&<p className="field-help">This day has passed. Pick a new one whenever it suits you.</p>}
    {!item.done&&<p className="field-help">Marking a lesson done records that you did it together. It isn&apos;t a test.</p>}
    {label&&<p className="done-label"><CircleCheck size={16} aria-hidden="true"/>{label}</p>}
    {item.state==='unavailable'&&<p className="availability-label">No longer available</p>}{item.state==='retired'&&<p className="availability-label">Retired from Explore, still yours to use</p>}{item.draft&&<p className="availability-label">Made by you, private until it is reviewed</p>}
    {item.state!=='unavailable'&&<div className="button-row">
      <Link className="button button-primary" href={lessonHref(item)}>Start</Link>
      {item.done?<Button type="button" variant="secondary" disabled={busy} onClick={onAgain}><RotateCcw size={15} aria-hidden="true"/>Do it again</Button>:<Button type="button" variant="secondary" disabled={busy} onClick={onDone}><CircleCheck size={15} aria-hidden="true"/>Mark done</Button>}</div>}
    <form className="plan-dialog-move" onSubmit={event=>{event.preventDefault();onMove(`${day}T${time}`);}}><DayFields day={day} time={time} setDay={setDay} setTime={setTime}/><Button type="submit" variant="secondary" disabled={busy||!day||!time}>{item.scheduledFor?'Move to this day':'Add to calendar'}</Button></form>
    <div className="plan-dialog-remove">{item.scheduledFor&&<button type="button" className="text-link" disabled={busy} onClick={onUnschedule}><CalendarX2 size={15} aria-hidden="true"/>Remove from calendar</button>}{onRemove&&<button type="button" className="text-link" disabled={busy} onClick={onRemove}><Trash2 size={15} aria-hidden="true"/>Remove from My Plan</button>}</div>
  </Modal>;
}
