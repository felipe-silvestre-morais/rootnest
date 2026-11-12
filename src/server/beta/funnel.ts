import type {Pool} from 'pg';
import {withContentActor} from '../db/content-context';

// Mirrors funnel_daily.event (migration 0020).
export const funnelEvents={explore_view:'Explore visits',search:'Searches',lesson_view:'Lesson page views',path_view:'Path page views',download:'Downloads',save:'Saves to My Library',sign_up:'New accounts',rating:'Ratings saved',report:'Problems reported',path_create:'Paths made or adapted',plan_add:'Added to a child’s plan',path_share:'Paths shared by parents',lesson_done:'Lessons marked done'} as const;
export type FunnelEvent=keyof typeof funnelEvents;
type HeaderSource={get(name:string):string|null};

// Browsers asking not to be tracked are not counted, even as an anonymous total.
export function countsVisit(headers:HeaderSource|null|undefined){return !(headers?.get('sec-gpc')==='1'||headers?.get('dnt')==='1');}
// Counting never blocks or breaks the page that triggered it.
export async function recordFunnel(pool:Pool,event:FunnelEvent,headers?:HeaderSource|null){
  if(!(event in funnelEvents)||!countsVisit(headers))return;
  try{await withContentActor(pool,null,client=>client.query('SELECT record_funnel_event($1)',[event]));}
  catch{console.error('A funnel total could not be recorded. No visitor details were kept.');}
}
// Page views and downloads happen on every visit. Adding each one at once made every busy page wait its turn on the
// day's counter row, so these are kept in this process for a few seconds and added together (migration 0061).
// A server that stops loses at most the last few seconds of totals.
const FLUSH_MS=5000;
const pending=new Map<Pool,Map<FunnelEvent,number>>();
let timer:ReturnType<typeof setTimeout>|undefined;
export function countFunnel(pool:Pool,event:FunnelEvent,headers?:HeaderSource|null){
  if(!(event in funnelEvents)||!countsVisit(headers))return;
  const events=pending.get(pool)??new Map<FunnelEvent,number>();pending.set(pool,events);
  events.set(event,(events.get(event)??0)+1);
  if(!timer){timer=setTimeout(()=>{void flushFunnel();},FLUSH_MS);timer.unref?.();}
}
export async function flushFunnel(){
  if(timer){clearTimeout(timer);timer=undefined;}
  const batches=[...pending];pending.clear();
  await Promise.all(batches.map(async([pool,events])=>{
    try{await withContentActor(pool,null,async client=>{for(const [event,amount] of events)await client.query('SELECT record_funnel_event($1,$2)',[event,amount]);});}
    catch{console.error('Some funnel totals could not be recorded. No visitor details were kept.');}
  }));
}
export async function funnelTotals(pool:Pool,actor:string,days=14){
  return withContentActor(pool,actor,async client=>(await client.query(`SELECT to_char(d.day,'YYYY-MM-DD') AS day,f.event,coalesce(f.total,0)::int AS total
    FROM generate_series((now() AT TIME ZONE 'UTC')::date-($1::int-1),(now() AT TIME ZONE 'UTC')::date,'1 day') AS d(day)
    LEFT JOIN funnel_daily f ON f.day=d.day ORDER BY d.day`,[days])).rows as {day:string;event:FunnelEvent|null;total:number}[]);
}
// Per-lesson totals shown on the lesson page. Same promise as the funnel: anonymous, skipped
// for browsers that ask not to be tracked, and never able to fail a download.
export async function recordLessonStat(pool:Pool,revisionId:string,kind:'download'|'print',headers:HeaderSource){
  if(!countsVisit(headers))return;
  try{await withContentActor(pool,null,client=>client.query('SELECT record_lesson_stat($1,$2)',[revisionId,kind]));}catch{console.error('A lesson total could not be recorded.');}
}
