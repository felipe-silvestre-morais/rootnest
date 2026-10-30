import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {difficulties} from '@/features/catalogue/filters';
import {lessonTypes,type LessonType} from '@/features/authoring/document';
import type {ChildColour} from '@/features/plans/children';
import {withContentActor} from '../db/content-context';

// Specs 18–19: assignments (created by the database with each plan entry), their
// completions, and explicit updates to newer versions. Child data: never log it.
export type EntryState='available'|'retired'|'unavailable';
export type Update={revisionId:string;revisionNumber:number};
export type Assignment={id:string;entryId:string;position:number;lessonId:string;revisionId:string;title:string;minutes:number;state:EntryState;
  done:boolean;completions:number;lastCompletedAt:string|null;doneWithEarlier:boolean;retired:boolean;update:Update|null};
export type Change={label:string;from:string;to:string};
export type LessonChanges={kind:'lesson';title:string;fromNumber:number|null;toNumber:number;fromAvailable:boolean;changes:Change[];goalsAdded:string[];goalsRemoved:string[];notes:string[]};
export type PathChanges={kind:'path';title:string;fromNumber:number|null;toNumber:number;changes:Change[];added:string[];removed:{title:string;done:boolean}[];updated:string[];order:string[];orderChanged:boolean;notes:string[]};
export type NextLesson={assignmentId:string;revisionId:string;title:string;minutes:number;from:string|null};
export type ContinueCard={child:{id:string;nickname:string;colour:ChildColour;age:number};planTitle:string;next:NextLesson|null;done:number;total:number};

const fallback='A lesson that is no longer available';
const isDone=(last:Date|null,reopened:Date|null)=>!!last&&(!reopened||last>reopened);
function failure(error:unknown):never{
  const message=typeof error==='object'&&error&&'message' in error?String(error.message):'';
  if(message.includes('rootnest:no-update'))throw new ContentError('That newer version is no longer available to use. Reload to see what is current.',409);
  if(message.includes('rootnest:unavailable'))throw new ContentError('This lesson is no longer available, so it cannot be marked done.',409);
  throw error;
}
async function attempt<T>(run:()=>Promise<T>){try{return await run();}catch(error){return failure(error);}}

// Every assignment in one plan, in entry then step order, with progress and any newer lesson version.
export async function assignmentsFor(client:PoolClient,planId:string):Promise<Assignment[]>{
  return (await client.query(`SELECT a.id,a.entry_id,a.position,a.lesson_id,a.lesson_revision_id,a.retired_at,a.reopened_at,r.title,r.minutes,r.visibility,e.position AS entry_position,e.title AS entry_title,e.lesson_id IS NOT NULL AS lesson_entry,
      (SELECT count(*)::int FROM lesson_completion c WHERE c.assignment_id=a.id) AS completions,
      (SELECT c.completed_at FROM lesson_completion c WHERE c.assignment_id=a.id ORDER BY c.completed_at DESC LIMIT 1) AS last_done,
      (SELECT c.lesson_revision_id FROM lesson_completion c WHERE c.assignment_id=a.id ORDER BY c.completed_at DESC LIMIT 1) AS last_revision,
      n.id AS update_id,n.revision_number AS update_number
    FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id LEFT JOIN lesson_revision r ON r.id=a.lesson_revision_id AND r.status='approved'
    LEFT JOIN LATERAL (SELECT x.id,x.revision_number FROM lesson_revision x WHERE x.lesson_id=a.lesson_id AND x.status='approved' AND x.visibility='public' AND x.revision_number>lesson_revision_number(a.lesson_revision_id) ORDER BY x.revision_number DESC LIMIT 1) n ON a.retired_at IS NULL
    WHERE e.curriculum_id=$1 ORDER BY e.position,a.retired_at NULLS FIRST,a.position`,[planId])).rows.map(row=>{
    const done=isDone(row.last_done,row.reopened_at);
    return {id:row.id,entryId:row.entry_id,position:row.position,lessonId:row.lesson_id,revisionId:row.lesson_revision_id,title:row.title??(row.lesson_entry?row.entry_title:fallback),minutes:row.minutes??0,
      state:!row.title?'unavailable':row.visibility==='public'?'available':'retired',done,completions:row.completions,lastCompletedAt:row.last_done?new Date(row.last_done).toISOString():null,
      doneWithEarlier:done&&row.last_revision!==row.lesson_revision_id,retired:!!row.retired_at,update:row.update_id?{revisionId:row.update_id,revisionNumber:row.update_number}:null};
  });
}
// The newest version of a planned path the parent could move to, if newer than the pinned one.
export async function pathUpdateFor(client:PoolClient,actor:string,pathId:string,revisionId:string):Promise<Update|null>{
  const row=(await client.query(`SELECT n.id,n.revision_number FROM path_revision n JOIN learning_path p ON p.id=n.path_id
    WHERE n.path_id=$1 AND n.revision_number>coalesce((SELECT revision_number FROM path_revision WHERE id=$2),0) AND (
      (p.kind='parent' AND p.owner_id=$3 AND p.removed_at IS NULL AND n.sealed_at IS NOT NULL)
      OR (n.status='approved' AND n.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=n.id AND (l.status<>'approved' OR l.visibility<>'public'))))
    ORDER BY n.revision_number DESC LIMIT 1`,[pathId,revisionId,actor])).rows[0];
  return row?{revisionId:row.id,revisionNumber:row.revision_number}:null;
}

async function ownAssignment(client:PoolClient,id:string){const row=(await client.query('SELECT id FROM assigned_lesson WHERE id=$1',[id])).rows[0];if(!row)throw new ContentError('This plan item could not be found.',404);}
export async function markDone(pool:Pool,actor:string,id:string){return attempt(()=>withContentActor(pool,actor,async client=>{await ownAssignment(client,id);await client.query('INSERT INTO lesson_completion(assignment_id,lesson_revision_id) VALUES($1,(SELECT lesson_revision_id FROM assigned_lesson WHERE id=$1))',[id]);return {done:true};}));}
// Undo removes the most recent completion, nothing older.
export async function undoDone(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await ownAssignment(client,id);
  const removed=await client.query('DELETE FROM lesson_completion WHERE id=(SELECT id FROM lesson_completion WHERE assignment_id=$1 ORDER BY completed_at DESC LIMIT 1)',[id]);
  if(!removed.rowCount)throw new ContentError('There is nothing to undo for this lesson.',409);return {done:false};});}
export async function doAgain(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await ownAssignment(client,id);await client.query('SELECT reopen_assignment($1)',[id]);return {done:false};});}
export async function updateAssignment(pool:Pool,actor:string,id:string,revisionId:string){return attempt(()=>withContentActor(pool,actor,async client=>{await ownAssignment(client,id);await client.query('SELECT update_assignment($1,$2)',[id,revisionId]);return {updated:true};}));}
export async function updatePathEntry(pool:Pool,actor:string,entryId:string,revisionId:string){return attempt(()=>withContentActor(pool,actor,async client=>{
  if(!(await client.query('UPDATE curriculum_entry SET path_revision_id=$2 WHERE id=$1 AND path_id IS NOT NULL',[entryId,revisionId])).rowCount)throw new ContentError('This plan item could not be found.',404);return {updated:true};
}));}

function compare(changes:Change[],label:string,from:unknown,to:unknown){const a=String(from??''),b=String(to??'');if(a!==b)changes.push({label,from:a||'(empty)',to:b||'(empty)'});}
const lessonFields=`r.id,r.revision_number,r.title,r.description,r.age_min,r.age_max,r.minutes,r.difficulty,r.activity_type,r.objectives,r.parent_guidance,r.answers,(SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id) AS pages`;
// Exactly what moving an assignment to a newer lesson version would change.
export async function lessonChanges(pool:Pool,actor:string,assignmentId:string,toRevisionId:string):Promise<LessonChanges>{return withContentActor(pool,actor,async client=>{
  const a=(await client.query('SELECT lesson_id,lesson_revision_id FROM assigned_lesson WHERE id=$1',[assignmentId])).rows[0];if(!a)throw new ContentError('This plan item could not be found.',404);
  const to=(await client.query(`SELECT ${lessonFields} FROM lesson_revision r WHERE r.id=$1 AND r.lesson_id=$2 AND r.status='approved' AND r.visibility='public'`,[toRevisionId,a.lesson_id])).rows[0];
  if(!to)throw new ContentError('That newer version is no longer available.',404);
  const from=(await client.query(`SELECT ${lessonFields} FROM lesson_revision r WHERE r.id=$1 AND r.status='approved'`,[a.lesson_revision_id])).rows[0];
  const result:LessonChanges={kind:'lesson',title:to.title,fromNumber:from?.revision_number??null,toNumber:to.revision_number,fromAvailable:!!from,changes:[],goalsAdded:[],goalsRemoved:[],notes:[]};
  if(!from){result.notes.push('The version in this plan is no longer available, so only the new version can be used.');return result;}
  compare(result.changes,'Name',from.title,to.title);compare(result.changes,'Summary',from.description,to.description);
  compare(result.changes,'Ages',`${from.age_min}–${from.age_max}`,`${to.age_min}–${to.age_max}`);compare(result.changes,'Time',`About ${from.minutes} min`,`About ${to.minutes} min`);
  compare(result.changes,'Difficulty',difficulties[from.difficulty as keyof typeof difficulties]??from.difficulty,difficulties[to.difficulty as keyof typeof difficulties]??to.difficulty);
  compare(result.changes,'Activity',lessonTypes[from.activity_type as LessonType]??from.activity_type,lessonTypes[to.activity_type as LessonType]??to.activity_type);
  compare(result.changes,'Pages',`${from.pages} A4 ${from.pages===1?'page':'pages'}`,`${to.pages} A4 ${to.pages===1?'page':'pages'}`);
  result.goalsAdded=(to.objectives as string[]).filter(goal=>!(from.objectives as string[]).includes(goal));result.goalsRemoved=(from.objectives as string[]).filter(goal=>!(to.objectives as string[]).includes(goal));
  if(from.parent_guidance!==to.parent_guidance)result.notes.push('The parent guide has changed.');
  if(JSON.stringify(from.answers)!==JSON.stringify(to.answers))result.notes.push('The answers have changed.');
  if(!result.changes.length&&!result.goalsAdded.length&&!result.goalsRemoved.length&&!result.notes.length)result.notes.push('The details are the same; the lesson pages themselves may have been improved.');
  result.notes.push('Past completions stay in the history.');
  return result;
});}
// Exactly what moving a path entry to a newer path version would change, per lesson.
export async function pathChanges(pool:Pool,actor:string,entryId:string,toRevisionId:string):Promise<PathChanges>{return withContentActor(pool,actor,async client=>{
  const entry=(await client.query('SELECT id,curriculum_id,path_id,path_revision_id FROM curriculum_entry WHERE id=$1 AND path_id IS NOT NULL',[entryId])).rows[0];if(!entry)throw new ContentError('This plan item could not be found.',404);
  const update=await pathUpdateFor(client,actor,entry.path_id,entry.path_revision_id);if(!update||update.revisionId!==toRevisionId)throw new ContentError('That newer version is no longer available.',404);
  const to=(await client.query('SELECT title,age_min,age_max,revision_number FROM path_revision WHERE id=$1',[toRevisionId])).rows[0];
  const from=(await client.query('SELECT title,age_min,age_max,revision_number FROM path_revision WHERE id=$1',[entry.path_revision_id])).rows[0];
  const items=(await client.query(`SELECT i.lesson_id,i.lesson_revision_id,i.position,l.title,l.revision_number FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=$1 ORDER BY i.position`,[toRevisionId])).rows;
  const current=(await assignmentsFor(client,entry.curriculum_id)).filter(item=>item.entryId===entryId&&!item.retired);
  const numbers=new Map((await client.query('SELECT id,revision_number FROM lesson_revision WHERE id=ANY($1::uuid[])',[current.map(item=>item.revisionId)])).rows.map(row=>[row.id,row.revision_number]));
  const byLesson=new Map(current.map(item=>[item.lessonId,item])),incoming=new Set(items.map(item=>item.lesson_id));
  const result:PathChanges={kind:'path',title:to.title,fromNumber:from?.revision_number??null,toNumber:to.revision_number,changes:[],added:[],removed:[],updated:[],order:items.map(item=>item.title),orderChanged:false,notes:[]};
  if(from){compare(result.changes,'Name',from.title,to.title);compare(result.changes,'Ages',`${from.age_min}–${from.age_max}`,`${to.age_min}–${to.age_max}`);}
  for(const item of items){const mine=byLesson.get(item.lesson_id);if(!mine)result.added.push(item.title);else if((numbers.get(mine.revisionId)??0)<item.revision_number)result.updated.push(item.title);}
  for(const mine of current)if(!incoming.has(mine.lessonId))result.removed.push({title:mine.title,done:mine.completions>0});
  const kept=current.filter(item=>incoming.has(item.lessonId)).map(item=>item.lessonId),next=items.filter(item=>byLesson.has(item.lesson_id)).map(item=>item.lesson_id);
  result.orderChanged=kept.join()!==next.join();
  if(result.removed.some(item=>item.done))result.notes.push('Removed lessons you already did stay in the history as “No longer in this path”.');
  result.notes.push(`Progress is kept for the ${current.length-result.removed.length} lessons that stay.`);
  if(!result.changes.length&&!result.added.length&&!result.removed.length&&!result.updated.length&&!result.orderChanged)result.notes.unshift('The lessons and order are the same; only the notes changed.');
  return result;
});}

// Home: the next lesson for each child, from the active plan, skipping done and unavailable ones.
export async function continueLearning(pool:Pool,actor:string):Promise<ContinueCard[]>{return withContentActor(pool,actor,async client=>{
  const kids=(await client.query('SELECT k.id,k.nickname,k.colour,k.age,c.id AS plan_id,c.title FROM child_profile k JOIN curriculum c ON c.child_id=k.id AND c.active ORDER BY k.created_at,k.id')).rows;
  const cards:ContinueCard[]=[];
  for(const kid of kids){
    const all=(await assignmentsFor(client,kid.plan_id)).filter(item=>!item.retired);
    const paths=new Map((await client.query('SELECT id,title FROM curriculum_entry WHERE curriculum_id=$1 AND path_id IS NOT NULL',[kid.plan_id])).rows.map(row=>[row.id,row.title as string]));
    const next=all.find(item=>!item.done&&item.state!=='unavailable');
    cards.push({child:{id:kid.id,nickname:kid.nickname,colour:kid.colour,age:kid.age},planTitle:kid.title,done:all.filter(item=>item.done).length,total:all.length,
      next:next?{assignmentId:next.id,revisionId:next.revisionId,title:next.title,minutes:next.minutes,from:paths.get(next.entryId)??null}:null});
  }
  return cards;
});}
