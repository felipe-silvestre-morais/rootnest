import {assertLessonOpen,assertPathOpen} from '@/server/access/premium';
import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {entryLimit,pathDates,type PathSchedule,type PlanKind} from '@/features/plans/calendar';
import {withContentActor} from '../db/content-context';
import {assignmentsFor,type Assignment,type EntryState} from './progress';

// One calendar per account, readable only by that account (RLS, migration 0037).
// Never log or count anything from these records.
export type {EntryState} from './progress';
// Specs 18–19: each entry carries its assignments, progress and any newer path version.
export type PlanEntry={id:string;position:number;kind:PlanKind;identityId:string;revisionId:string;title:string;state:EntryState;ageMin:number|null;ageMax:number|null;minutes:number;own:boolean;premium:boolean;assignments:Assignment[];done:number;total:number};
export type MyPlan={entries:PlanEntry[]};

const code=(error:unknown)=>typeof error==='object'&&error?{code:'code' in error?error.code:'',message:'message' in error?String(error.message):''}:{code:'',message:''};
async function friendly<T>(run:()=>Promise<T>):Promise<T>{try{return await run();}catch(error){const {code:c,message}=code(error);
  if(message.includes('entrello:entry-limit'))throw new ContentError(`My Plan can hold up to ${entryLimit} lessons and paths.`,409);
  if(message.includes('entrello:unavailable'))throw new ContentError('This is no longer available to add to My Plan.',409);
  if(c==='23505')throw new ContentError('This is already in My Plan.',409);
  throw error;}}
const planOf=async(client:PoolClient)=>(await client.query('SELECT id FROM curriculum')).rows[0]?.id as string|undefined;
async function ensurePlan(client:PoolClient,actor:string){await client.query('INSERT INTO curriculum(parent_id) VALUES($1) ON CONFLICT(parent_id) DO NOTHING',[actor]);return (await planOf(client))!;}
async function renumber(client:PoolClient,planId:string,ids:string[]){for(const [index,id] of ids.entries())await client.query('UPDATE curriculum_entry SET position=$3 WHERE id=$1 AND curriculum_id=$2 AND position<>$3',[id,planId,index+1]);}
async function entryIds(client:PoolClient,planId:string){return (await client.query('SELECT id FROM curriculum_entry WHERE curriculum_id=$1 ORDER BY position',[planId])).rows.map(row=>row.id as string);}

export async function myPlan(pool:Pool,actor:string):Promise<MyPlan>{return withContentActor(pool,actor,async client=>{
  const planId=await planOf(client);if(!planId)return {entries:[]};
  const assignments=await assignmentsFor(client,planId);
  const lessons=(await client.query(`SELECT e.id,e.position,e.lesson_id,e.lesson_revision_id,e.title AS saved_title,r.title,r.age_min,r.age_max,r.minutes,r.status,r.visibility,(SELECT l.premium FROM lesson l WHERE l.id=e.lesson_id) AS premium FROM curriculum_entry e
    LEFT JOIN lesson_revision r ON r.id=e.lesson_revision_id AND r.status<>'withdrawn' WHERE e.curriculum_id=$1 AND e.lesson_id IS NOT NULL`,[planId])).rows;
  const paths=(await client.query(`SELECT e.id,e.position,e.path_id,e.path_revision_id,e.title AS saved_title,r.title,r.age_min,r.age_max,r.status,r.visibility,p.kind,p.premium,p.owner_id=$2 AND p.removed_at IS NULL AS own FROM curriculum_entry e
    LEFT JOIN path_revision r ON r.id=e.path_revision_id AND r.status IN ('approved','draft') LEFT JOIN learning_path p ON p.id=r.path_id WHERE e.curriculum_id=$1 AND e.path_id IS NOT NULL`,[planId,actor])).rows;
  const of=(entry:string)=>assignments.filter(item=>item.entryId===entry),progress=(items:Assignment[])=>({done:items.filter(item=>item.done&&!item.retired).length,total:items.filter(item=>!item.retired).length});
  const entries:PlanEntry[]=lessons.map(row=>({id:row.id,position:row.position,kind:'lesson' as const,identityId:row.lesson_id,revisionId:row.lesson_revision_id,title:row.title??row.saved_title,
    state:(row.title===null?'unavailable':row.visibility==='public'||row.status!=='approved'?'available':'retired') as EntryState,ageMin:row.age_min,ageMax:row.age_max,minutes:row.minutes??0,own:false,premium:row.premium===true,assignments:of(row.id),...progress(of(row.id))}));
  for(const row of paths){const items=of(row.id);
    entries.push({id:row.id,position:row.position,kind:'path',identityId:row.path_id,revisionId:row.path_revision_id,title:row.title??row.saved_title,own:row.kind==='parent'&&row.own===true,premium:row.premium===true,
      state:!row.title?'unavailable':row.own||row.visibility==='public'?'available':row.status==='approved'?'retired':'unavailable',ageMin:row.age_min,ageMax:row.age_max,
      minutes:items.filter(item=>!item.retired).reduce((sum,item)=>sum+item.minutes,0),assignments:items,...progress(items)});
  }
  return {entries:entries.sort((a,b)=>a.position-b.position)};
});}
export async function inPlan(pool:Pool,actor:string,kind:PlanKind,identityId:string){return withContentActor(pool,actor,async client=>!!(await client.query(`SELECT 1 FROM curriculum_entry WHERE ${kind==='lesson'?'lesson_id':'path_id'}=$1 LIMIT 1`,[identityId])).rowCount);}
export async function plannedKeys(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>(await client.query('SELECT lesson_id,path_id FROM curriculum_entry')).rows.map(row=>row.lesson_id?`lesson:${row.lesson_id}`:`path:${row.path_id}`));}
// Adds at the end of the plan, or at a position (used by Undo), with an optional date for a lesson.
export async function addToPlan(pool:Pool,actor:string,input:{kind:PlanKind;revisionId:string;position?:unknown;at?:string}){return friendly(()=>withContentActor(pool,actor,async client=>{
  const planId=await ensurePlan(client,actor);
  const target=(await client.query(input.kind==='lesson'?'SELECT lesson_id AS identity FROM lesson_revision WHERE id=$1':'SELECT path_id AS identity FROM path_revision WHERE id=$1',[input.revisionId])).rows[0];
  if(!target)throw new ContentError('This is no longer available to add to My Plan.',404);
  // A free path may hold premium lessons: they join the plan and show locked. Premium items need Premium.
  await (input.kind==='lesson'?assertLessonOpen:assertPathOpen)(client,input.revisionId);
  const ids=await entryIds(client,planId),position=Number.isInteger(input.position)&&Number(input.position)>=1?Math.min(Number(input.position),ids.length+1):ids.length+1;
  await client.query('UPDATE curriculum_entry SET position=position+1 WHERE curriculum_id=$1 AND position>=$2',[planId,position]);
  const id=(await client.query(input.kind==='lesson'?'INSERT INTO curriculum_entry(curriculum_id,position,lesson_id,lesson_revision_id) VALUES($1,$2,$3,$4) RETURNING id':'INSERT INTO curriculum_entry(curriculum_id,position,path_id,path_revision_id) VALUES($1,$2,$3,$4) RETURNING id',[planId,position,target.identity,input.revisionId])).rows[0].id as string;
  if(input.at&&input.kind==='lesson')await client.query('SELECT schedule_assignment(id,$2::timestamp) FROM assigned_lesson WHERE entry_id=$1',[id,input.at]);
  return {id,message:'Added to My Plan.'};
}));}
export async function removeEntry(pool:Pool,actor:string,entryId:string){return withContentActor(pool,actor,async client=>{
  const entry=(await client.query('SELECT * FROM curriculum_entry WHERE id=$1',[entryId])).rows[0];if(!entry)throw new ContentError('This plan item could not be found.',404);
  await client.query('DELETE FROM curriculum_entry WHERE id=$1',[entryId]);await renumber(client,entry.curriculum_id,await entryIds(client,entry.curriculum_id));
  return {kind:(entry.lesson_id?'lesson':'path') as PlanKind,revisionId:(entry.lesson_revision_id??entry.path_revision_id) as string,position:entry.position as number,title:entry.title as string};
});}
const schedule=(client:PoolClient,id:string,at:string|null)=>client.query('SELECT schedule_assignment($1,$2::timestamp)',[id,at]);
export async function scheduleAssignment(pool:Pool,actor:string,id:string,at:string|null){return withContentActor(pool,actor,async client=>{
  if(!(await client.query('SELECT 1 FROM assigned_lesson WHERE id=$1 AND retired_at IS NULL',[id])).rowCount)throw new ContentError('This plan item could not be found.',404);
  await schedule(client,id,at);return {at};
});}
// Fills the chosen weekdays with the path's lessons still to do, in order. Each can then move on its own.
export async function schedulePath(pool:Pool,actor:string,entryId:string,input:PathSchedule){return withContentActor(pool,actor,async client=>{
  const entry=(await client.query('SELECT curriculum_id FROM curriculum_entry WHERE id=$1 AND path_id IS NOT NULL',[entryId])).rows[0];if(!entry)throw new ContentError('This plan item could not be found.',404);
  const items=(await assignmentsFor(client,entry.curriculum_id)).filter(item=>item.entryId===entryId&&!item.retired&&!item.done&&item.state!=='unavailable'),dates=pathDates(items.length,input);
  for(const [index,item] of items.entries())await schedule(client,item.id,dates[index]);
  return {scheduled:items.length};
});}
