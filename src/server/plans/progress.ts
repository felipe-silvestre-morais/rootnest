import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';

// Specs 18–19: assignments (created by the database with each plan entry) and their
// completions. Lessons and paths have one version, changed in place, so a plan follows
// them without updates (migrations 0043 and 0045). Private: never log it.
export type EntryState='available'|'retired'|'unavailable';
export type Assignment={id:string;entryId:string;position:number;lessonId:string;revisionId:string;title:string;minutes:number;state:EntryState;
  done:boolean;completions:number;lastCompletedAt:string|null;retired:boolean;scheduledFor:string|null;draft:boolean};
const fallback='A lesson that is no longer available';
const isDone=(last:Date|null,reopened:Date|null)=>!!last&&(!reopened||last>reopened);
function failure(error:unknown):never{
  const message=typeof error==='object'&&error&&'message' in error?String(error.message):'';
  if(message.includes('entrello:unavailable'))throw new ContentError('This lesson is no longer available, so it cannot be marked done.',409);
  throw error;
}
async function attempt<T>(run:()=>Promise<T>){try{return await run();}catch(error){return failure(error);}}

// Every assignment in one plan, in entry then step order, with progress.
export async function assignmentsFor(client:PoolClient,planId:string):Promise<Assignment[]>{
  return (await client.query(`SELECT a.id,a.entry_id,a.position,a.lesson_id,a.lesson_revision_id,a.retired_at,a.reopened_at,to_char(a.scheduled_for,'YYYY-MM-DD"T"HH24:MI') AS scheduled_for,r.title,r.minutes,r.status,r.visibility,e.position AS entry_position,e.title AS entry_title,e.lesson_id IS NOT NULL AS lesson_entry,
      (SELECT count(*)::int FROM lesson_completion c WHERE c.assignment_id=a.id) AS completions,
      (SELECT c.completed_at FROM lesson_completion c WHERE c.assignment_id=a.id ORDER BY c.completed_at DESC LIMIT 1) AS last_done
    FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id LEFT JOIN lesson_revision r ON r.id=a.lesson_revision_id AND r.status<>'withdrawn'
    WHERE e.curriculum_id=$1 ORDER BY e.position,a.retired_at NULLS FIRST,a.position`,[planId])).rows.map(row=>{
    const done=isDone(row.last_done,row.reopened_at);
    return {id:row.id,entryId:row.entry_id,position:row.position,lessonId:row.lesson_id,revisionId:row.lesson_revision_id,title:row.title??(row.lesson_entry?row.entry_title:fallback),minutes:row.minutes??0,
      state:row.title===null?'unavailable':row.visibility==='public'||row.status!=='approved'?'available':'retired',done,completions:row.completions,lastCompletedAt:row.last_done?new Date(row.last_done).toISOString():null,
      retired:!!row.retired_at,scheduledFor:row.scheduled_for,draft:!!row.status&&row.status!=='approved'};
  });
}
async function ownAssignment(client:PoolClient,id:string){const row=(await client.query('SELECT id FROM assigned_lesson WHERE id=$1',[id])).rows[0];if(!row)throw new ContentError('This plan item could not be found.',404);}
export async function markDone(pool:Pool,actor:string,id:string){return attempt(()=>withContentActor(pool,actor,async client=>{await ownAssignment(client,id);await client.query('INSERT INTO lesson_completion(assignment_id,lesson_revision_id) VALUES($1,(SELECT lesson_revision_id FROM assigned_lesson WHERE id=$1))',[id]);return {done:true};}));}
// Undo removes the most recent completion, nothing older.
export async function undoDone(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await ownAssignment(client,id);
  const removed=await client.query('DELETE FROM lesson_completion WHERE id=(SELECT id FROM lesson_completion WHERE assignment_id=$1 ORDER BY completed_at DESC LIMIT 1)',[id]);
  if(!removed.rowCount)throw new ContentError('There is nothing to undo for this lesson.',409);return {done:false};});}
export async function doAgain(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await ownAssignment(client,id);await client.query('SELECT reopen_assignment($1)',[id]);return {done:false};});}
