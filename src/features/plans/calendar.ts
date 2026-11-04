import {ContentError} from '@/features/authoring/document';

// My Plan: one calendar per account. Times are the family's wall clock, kept as
// plain "YYYY-MM-DDTHH:MM" text so they never shift between time zones.
export type PlanKind='lesson'|'path';
export type PathSchedule={start:string;weekdays:number[];time:string};
export const entryLimit=300,defaultTime='16:00',weekdayNames=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

export function planKind(value:unknown):PlanKind{if(value!=='lesson'&&value!=='path')throw new ContentError('Choose a lesson or learning path.');return value;}
const toDate=(day:string)=>{const [year,month,date]=day.split('-').map(Number);return new Date(year,month-1,date);};
const two=(n:number)=>String(n).padStart(2,'0');
export const dayKey=(date=new Date())=>`${date.getFullYear()}-${two(date.getMonth()+1)}-${two(date.getDate())}`;
export const addDays=(day:string,days:number)=>{const date=toDate(day);date.setDate(date.getDate()+days);return dayKey(date);};
// 0 is Monday: weeks here start on a Monday.
export const weekdayOf=(day:string)=>(toDate(day).getDay()+6)%7;
export const weekStart=(day:string)=>addDays(day,-weekdayOf(day));
export const addMonths=(day:string,months:number)=>{const date=toDate(day);date.setDate(1);date.setMonth(date.getMonth()+months);return dayKey(date);};
export const weekDays=(day:string)=>Array.from({length:7},(_,index)=>addDays(weekStart(day),index));
// Whole weeks covering the month, so the grid always starts on a Monday.
export const monthDays=(day:string)=>{const first=`${day.slice(0,7)}-01`,start=weekStart(first),last=addDays(addMonths(first,1),-1),weeks=Math.ceil((weekdayOf(first)+Number(last.slice(8)))/7);return Array.from({length:weeks*7},(_,index)=>addDays(start,index));};

const format=(day:string,options:Intl.DateTimeFormatOptions)=>toDate(day).toLocaleDateString('en-GB',options);
export const dayName=(day:string)=>format(day,{weekday:'long',day:'numeric',month:'long'});
export const shortDay=(day:string)=>format(day,{weekday:'short'});
export const monthName=(day:string)=>format(day,{month:'long',year:'numeric'});
export const weekName=(day:string)=>{const first=weekStart(day),last=addDays(first,6);return first.slice(0,7)===last.slice(0,7)?`${Number(first.slice(8))}–${format(last,{day:'numeric',month:'long'})}`:`${format(first,{day:'numeric',month:'short'})} – ${format(last,{day:'numeric',month:'short'})}`;};
export function whenLabel(moment:string,today:string){const day=moment.slice(0,10),time=moment.slice(11,16);return `${day===today?'Today':day===addDays(today,1)?'Tomorrow':dayName(day)} at ${time}`;}

const momentPattern=/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/,dayPattern=/^\d{4}-\d{2}-\d{2}$/,timePattern=/^([01]\d|2[0-3]):[0-5]\d$/;
const realDay=(day:string)=>dayPattern.test(day)&&Number(day.slice(0,4))>=2000&&Number(day.slice(0,4))<=2100&&dayKey(toDate(day))===day;
export function validMoment(value:unknown){if(typeof value!=='string'||!momentPattern.test(value)||!realDay(value.slice(0,10)))throw new ContentError('Choose a day and a time.');return value;}
export function validPathSchedule(value:unknown):PathSchedule{
  const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>,weekdays=Array.isArray(v.weekdays)?[...new Set(v.weekdays)].filter(day=>Number.isInteger(day)&&Number(day)>=0&&Number(day)<=6).map(Number).sort():[];
  if(typeof v.start!=='string'||!realDay(v.start))throw new ContentError('Choose a start date.');
  if(!weekdays.length)throw new ContentError('Choose at least one day of the week.');
  if(typeof v.time!=='string'||!timePattern.test(v.time))throw new ContentError('Choose a time.');
  return {start:v.start,weekdays,time:v.time};
}
// The next dates on the chosen weekdays, in order, from the start date.
export function pathDates(count:number,{start,weekdays,time}:PathSchedule){const dates:string[]=[];for(let day=start;dates.length<count;day=addDays(day,1))if(weekdays.includes(weekdayOf(day)))dates.push(`${day}T${time}`);return dates;}

type Plannable={scheduledFor:string|null;done:boolean;state:string;retired:boolean};
const open=<T extends Plannable>(item:T)=>!item.done&&!item.retired&&item.state!=='unavailable';
// The soonest lesson from today on; otherwise the first one still without a date.
export function nextUp<T extends Plannable>(items:T[],today:string):T|null{
  const dated=items.filter(item=>open(item)&&item.scheduledFor&&item.scheduledFor.slice(0,10)>=today).sort((a,b)=>a.scheduledFor!.localeCompare(b.scheduledFor!));
  return dated[0]??items.find(item=>open(item)&&!item.scheduledFor)??null;
}
