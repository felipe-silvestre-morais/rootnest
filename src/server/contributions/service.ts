import type {Pool} from 'pg';
import {ContentError,validateLesson} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {insertRevision} from '../authoring/service';
import {submitForReview} from '../editorial/service';

// Spec 20: lessons parents make and submit. Editing reuses the authoring service,
// which lets a lesson's author (or an admin) edit it; editorial rules are unchanged.
// From 2026-11, rightsTransfer (stored as rights_transfer) records the parent's licence to Rootnest, not a transfer.
export const contributionTerms='rootnest-contribution-2026-11';
export type ContributionStatus='draft'|'waiting'|'changes'|'rejected'|'approved'|'published'|'retired'|'withdrawn';
export type Contribution={lessonId:string;revisionId:string;revisionNumber:number;title:string;status:ContributionStatus;reason:string;published:boolean;publicRevisionId:string|null;updatedAt:string};
export const contributionLabels:Record<ContributionStatus,string>={draft:'Draft · private to you and Rootnest admins',waiting:'Waiting for review',changes:'Changes requested',rejected:'Not accepted',approved:'Approved · not yet in Explore',published:'Published in Explore',retired:'Retired from Explore',withdrawn:'Withdrawn'};

function statusOf(row:{status:string;visibility:string;decision:string|null}):ContributionStatus{
  if(row.status==='pending')return 'waiting';
  if(row.status==='rejected')return 'rejected';
  if(row.status==='withdrawn')return 'withdrawn';
  if(row.status==='approved')return row.visibility==='public'?'published':row.decision==='unpublished'?'retired':'approved';
  return row.decision==='changes_requested'?'changes':'draft';
}
export async function myLessons(pool:Pool,actor:string):Promise<Contribution[]>{return withContentActor(pool,actor,async client=>(await client.query(`SELECT DISTINCT ON (l.id) l.id AS lesson_id,r.id,r.revision_number,r.title,r.status,r.visibility,r.created_at,
    (SELECT e.action FROM editorial_event e WHERE e.revision_id=r.id ORDER BY e.created_at DESC LIMIT 1) AS decision,
    (SELECT e.reason FROM editorial_event e WHERE e.revision_id=r.id AND e.reason<>'' ORDER BY e.created_at DESC LIMIT 1) AS reason,
    (SELECT p.id FROM lesson_revision p WHERE p.lesson_id=l.id AND p.status='approved' AND p.visibility='public' ORDER BY p.revision_number DESC LIMIT 1) AS public_revision
  FROM lesson l JOIN lesson_revision r ON r.lesson_id=l.id WHERE l.owner_id=$1 AND l.contributed ORDER BY l.id,r.revision_number DESC`,[actor])).rows
  .map(row=>{const status=statusOf(row);return {lessonId:row.lesson_id,revisionId:row.id,revisionNumber:row.revision_number,title:row.title,status,reason:['changes','rejected','withdrawn','retired'].includes(status)?row.reason??'':'',
    published:!!row.public_revision,publicRevisionId:row.public_revision,updatedAt:new Date(row.created_at).toISOString()};})
  .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));}
export async function createContribution(pool:Pool,actor:string,input:unknown){const doc=validateLesson(input);try{return await withContentActor(pool,actor,async client=>{
  const lesson=(await client.query("INSERT INTO lesson(owner_id,primary_topic_id,origin) VALUES($1,$2,'human') RETURNING id",[actor,doc.topicId])).rows[0];
  return insertRevision(client,lesson.id,1,doc);
});}catch(error){if(typeof error==='object'&&error&&'message' in error&&String(error.message).includes('rootnest:lesson-limit'))throw new ContentError('You can keep up to 40 lessons. Delete a draft you no longer need first.',409);throw error;}}
// The agreement is recorded for this exact revision, then the normal submission runs.
export async function submitContribution(pool:Pool,actor:string,revisionId:string,body:{editVersion?:unknown;ownWork?:unknown;rightsTransfer?:unknown}){
  if(body.ownWork!==true||body.rightsTransfer!==true)throw new ContentError('Please confirm both statements to submit your lesson.');
  await withContentActor(pool,actor,async client=>{
    const row=(await client.query("SELECT r.status FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1 AND l.owner_id=$2 AND l.contributed",[revisionId,actor])).rows[0];
    if(!row)throw new ContentError('This lesson could not be found.',404);if(row.status!=='draft')throw new ContentError('Only drafts can be submitted for review.',409);
    await client.query('INSERT INTO contribution_agreement(revision_id,user_id,terms_version,own_work,rights_transfer) VALUES($1,$2,$3,true,true) ON CONFLICT(revision_id) DO NOTHING',[revisionId,actor,contributionTerms]);
  });
  await submitForReview(pool,actor,revisionId,body.editVersion);
}
export async function hasAgreement(pool:Pool,actor:string,revisionId:string){return withContentActor(pool,actor,async client=>(await client.query('SELECT 1 FROM contribution_agreement WHERE revision_id=$1',[revisionId])).rowCount===1);}
// A lesson that was never approved is still the parent's own and can be deleted.
export async function deleteContribution(pool:Pool,actor:string,revisionId:string){return withContentActor(pool,actor,async client=>{
  const row=(await client.query('SELECT l.id FROM lesson l JOIN lesson_revision r ON r.lesson_id=l.id WHERE r.id=$1 AND l.owner_id=$2 AND l.contributed FOR UPDATE OF l',[revisionId,actor])).rows[0];const lessonId=row?.id as string;if(!row)throw new ContentError('This lesson could not be found.',404);
  if((await client.query('SELECT 1 FROM lesson_revision WHERE lesson_id=$1 AND approved_at IS NOT NULL LIMIT 1',[lessonId])).rowCount)throw new ContentError('Rootnest has published this lesson, so it stays available. Report a problem if something needs to change.',409);
  await client.query('DELETE FROM curriculum_entry WHERE lesson_id=$1',[lessonId]);await client.query('DELETE FROM lesson WHERE id=$1',[lessonId]);return {deleted:true};
});}
