'use client';
import {useState} from 'react';
import {ChevronLeft,ChevronRight,CircleCheck} from 'lucide-react';
import {addDays,addMonths,dayName,monthDays,monthName,shortDay,weekDays,weekName} from '@/features/plans/calendar';
import type {CalendarItem} from './plan-time';

type Props={today:string;items:CalendarItem[];onOpen:(item:CalendarItem)=>void;onDragItem:(item:CalendarItem)=>void;onDrop:(day:string)=>void};
const time=(item:CalendarItem)=>item.scheduledFor!.slice(11,16);

function Card({item,today,compact,onOpen,onDragItem}:{item:CalendarItem;today:string;compact?:boolean;onOpen:Props['onOpen'];onDragItem:Props['onDragItem']}){
  const past=!item.done&&item.scheduledFor!.slice(0,10)<today;
  return <div className={`calendar-card${item.done?' is-done':''}${past?' is-past':''}`} draggable onDragStart={event=>{event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',item.title);onDragItem(item);}}>
    <button type="button" onClick={()=>onOpen(item)} aria-label={`${item.title}, ${dayName(item.scheduledFor!.slice(0,10))} at ${time(item)}${item.done?', done':''}`}>
      <span className="calendar-card-time">{item.done&&<CircleCheck size={14} aria-hidden="true"/>}{time(item)}</span><strong>{item.title}</strong>{!compact&&<small>{item.minutes} min</small>}{past&&!compact&&<small className="calendar-card-move">Move to another day</small>}
    </button></div>;
}
function Day({day,today,children,className,label,onDrop}:{day:string;today:string;children:React.ReactNode;className:string;label:React.ReactNode;onDrop:Props['onDrop']}){
  const [over,setOver]=useState(false);
  return <section aria-label={dayName(day)} className={`${className}${day===today?' is-today':''}${day<today?' is-gone':''}${over?' is-over':''}`} onDragOver={event=>{event.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)} onDrop={event=>{event.preventDefault();setOver(false);onDrop(day);}}>{label}{children}</section>;
}
// The week by default, the month on request. Both are drop targets for anything draggable on the page.
export function PlanCalendar({today,items,onOpen,onDragItem,onDrop}:Props){
  const [view,setView]=useState<'week'|'month'>('week'),[anchor,setAnchor]=useState<string|null>(null),focus=anchor??today;
  const onDay=(day:string)=>items.filter(item=>item.scheduledFor?.slice(0,10)===day).sort((a,b)=>a.scheduledFor!.localeCompare(b.scheduledFor!));
  const step=(direction:number)=>setAnchor(view==='week'?addDays(focus,direction*7):addMonths(focus,direction));
  return <section className="plan-calendar" aria-labelledby="plan-calendar-title">
    <div className="calendar-bar"><h2 id="plan-calendar-title">{view==='week'?(weekDays(focus).includes(today)?'This week':'Week'):'Month'}<small>{view==='week'?weekName(focus):monthName(focus)}</small></h2>
      <div className="calendar-controls"><button type="button" className="calendar-arrow" aria-label={`Previous ${view}`} onClick={()=>step(-1)}><ChevronLeft size={20}/></button><button type="button" className="calendar-today" onClick={()=>setAnchor(null)}>Today</button><button type="button" className="calendar-arrow" aria-label={`Next ${view}`} onClick={()=>step(1)}><ChevronRight size={20}/></button>
        <div className="calendar-switch"><button type="button" aria-pressed={view==='week'} onClick={()=>setView('week')}>Week</button><button type="button" aria-pressed={view==='month'} onClick={()=>setView('month')}>Month</button></div></div></div>
    {view==='week'?<div className="calendar-week">{weekDays(focus).map(day=><Day key={day} day={day} today={today} onDrop={onDrop} className="calendar-day" label={<h3><span>{shortDay(day)}</span>{Number(day.slice(8))}</h3>}>
      <div className="calendar-day-items">{onDay(day).map(item=><Card key={item.id} item={item} today={today} onOpen={onOpen} onDragItem={onDragItem}/>)}</div></Day>)}</div>
    :<div className="calendar-month"><div className="calendar-month-names" aria-hidden="true">{weekDays(focus).map(day=><span key={day}>{shortDay(day)}</span>)}</div><div className="calendar-month-days">{monthDays(focus).map(day=>{const list=onDay(day),more=list.length-2;
      return <Day key={day} day={day} today={today} onDrop={onDrop} className={`calendar-cell${day.slice(0,7)===focus.slice(0,7)?'':' is-other-month'}`} label={<button type="button" className="calendar-cell-day" aria-label={`Open the week of ${dayName(day)}${list.length?`, ${list.length} planned`:''}`} onClick={()=>{setAnchor(day);setView('week');}}>{Number(day.slice(8))}{list.length>0&&<span className="calendar-cell-count" aria-hidden="true">{list.length}</span>}</button>}>
        <div className="calendar-cell-items">{list.slice(0,2).map(item=><Card key={item.id} item={item} today={today} compact onOpen={onOpen} onDragItem={onDragItem}/>)}{more>0&&<small>{more} more</small>}</div></Day>;})}</div></div>}
  </section>;
}
