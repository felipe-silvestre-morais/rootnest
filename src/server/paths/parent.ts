import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {validatePath,type PathDocument} from '@/features/paths/document';
import {withContentActor} from '../db/content-context';

// Spec 16: paths a parent makes, adapts and may share. Every save is a new sealed
// revision (migration 0021). Sharing publishes a version without editorial review
// when all its lessons are published and its text is clean (migration 0025).
export type StepState='available'|'retired'|'unavailable';
export type ParentStep={lessonId:string;revisionId:string;title:string;subject:string;subjectId:string;ageMin:number|null;ageMax:number|null;minutes:number;state:StepState};
export type ShareState={shared:boolean;sharedRevisionId:string|null;sharedVersion:number|null;blocked:string|null;problems:string[]};
export type ParentPathSummary={pathId:string;revisionId:string;revisionNumber:number;title:string;subject:string;ageMin:number;ageMax:number;lessons:number;minutes:number;updatedAt:string;adaptedFrom:string|null;shared:boolean};
export type ParentPath=ParentPathSummary&{document:PathDocument;steps:ParentStep[];history:{revisionId:string;revisionNumber:number;createdAt:string;lessons:number;shared:boolean}[];adaptedFromHref:{title:string;pathId:string}|null;adaptedFromParent:boolean;share:ShareState};
// A lesson the parent may build with: one they saved to My Library, or their own.
export type LessonOption={id:string;lessonId:string;title:string;subject:string;subjectId:string;ageMin:number;ageMax:number;minutes:number;state:'available'|'retired'};
export const parentPathLimit=50;

const lessonColumns=`r.id,r.lesson_id AS "lessonId",r.title,s.name AS subject,s.id AS "subjectId",r.age_min AS "ageMin",r.age_max AS "ageMax",r.minutes,CASE WHEN r.visibility='public' THEN 'available' ELSE 'retired' END AS state`;
const lessonJoins='JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id';
async function steps(client:PoolClient,revisionId:string):Promise<ParentStep[]>{
  return (await client.query(`SELECT i.lesson_id,i.lesson_revision_id,r.title,r.age_min,r.age_max,r.minutes,r.visibility,s.name AS subject,s.id AS subject_id FROM path_item i
    LEFT JOIN lesson_revision r ON r.id=i.lesson_revision_id AND r.status='approved' LEFT JOIN lesson l ON l.id=r.lesson_id LEFT JOIN topic t ON t.id=l.primary_topic_id LEFT JOIN subject s ON s.id=t.subject_id
    WHERE i.path_revision_id=$1 ORDER BY i.position`,[revisionId])).rows.map(row=>({lessonId:row.lesson_id,revisionId:row.lesson_revision_id,title:row.title??'A lesson that is no longer available',subject:row.subject??'',subjectId:row.subject_id??'',
      ageMin:row.age_min,ageMax:row.age_max,minutes:row.minutes??0,state:!row.title?'unavailable':row.visibility==='public'?'available':'retired'}));
}
async function libraryLessons(client:PoolClient,actor:string):Promise<LessonOption[]>{
  const saved=(await client.query(`SELECT ${lessonColumns} FROM saved_lesson b JOIN lesson_revision r ON r.id=b.revision_id AND r.status='approved' ${lessonJoins} WHERE b.user_id=$1`,[actor])).rows;
  const own=(await client.query(`SELECT DISTINCT ON (r.lesson_id) ${lessonColumns} FROM lesson_revision r ${lessonJoins} WHERE l.owner_id=$1 AND r.status='approved' ORDER BY r.lesson_id,r.revision_number DESC`,[actor])).rows;
  const byLesson=new Map<string,LessonOption>();for(const row of [...own,...saved])byLesson.set(row.lessonId,row);
  return [...byLesson.values()].sort((a,b)=>a.title.localeCompare(b.title,'en-GB'));
}
async function lockOwn(client:PoolClient,actor:string,pathId:string){
  const path=(await client.query("SELECT * FROM learning_path WHERE id=$1 AND owner_id=$2 AND kind='parent' AND removed_at IS NULL FOR UPDATE",[pathId,actor])).rows[0];
  if(!path)throw new ContentError('This path could not be found.',404);
  const latest=(await client.query('SELECT * FROM path_revision WHERE path_id=$1 ORDER BY revision_number DESC LIMIT 1',[pathId])).rows[0];
  return {path,latest};
}
// New picks come from the parent's library or own lessons; lessons already in this path may stay.
async function checkLessons(client:PoolClient,actor:string,pathId:string|null,doc:PathDocument){
  const allowed=new Map((await libraryLessons(client,actor)).map(row=>[row.id,row.lessonId]));
  if(pathId)for(const row of (await client.query("SELECT DISTINCT i.lesson_revision_id,i.lesson_id FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id JOIN lesson_revision r ON r.id=i.lesson_revision_id AND r.status='approved' WHERE p.path_id=$1",[pathId])).rows)allowed.set(row.lesson_revision_id,row.lesson_id);
  if(doc.revisionIds.some(id=>!allowed.has(id)))throw new ContentError('Choose lessons from your library. One of these lessons is not saved there or is no longer available.',409);
  if(new Set(doc.revisionIds.map(id=>allowed.get(id))).size!==doc.revisionIds.length)throw new ContentError('Use each lesson only once.');
  return allowed;
}
async function writeRevision(client:PoolClient,pathId:string,number:number,doc:PathDocument,lessons:Map<string,string>){
  const revision=(await client.query('INSERT INTO path_revision(path_id,revision_number,title,description,age_min,age_max,goal,prerequisites,tags) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[pathId,number,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.goal,JSON.stringify(doc.prerequisites),JSON.stringify(doc.tags??[])])).rows[0].id as string;
  for(const [index,id] of doc.revisionIds.entries())await client.query('INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,$4)',[revision,lessons.get(id),id,index+1]);
  await client.query('UPDATE path_revision SET sealed_at=now() WHERE id=$1',[revision]);
  return revision;
}
async function reserve(client:PoolClient,actor:string){
  await client.query("SELECT pg_advisory_xact_lock(hashtext('rootnest:paths:'||$1))",[actor]);
  if((await client.query("SELECT count(*)::int AS n FROM learning_path WHERE owner_id=$1 AND kind='parent' AND removed_at IS NULL",[actor])).rows[0].n>=parentPathLimit)throw new ContentError(`You can keep up to ${parentPathLimit} paths. Delete one you no longer use first.`,409);
}
const parse=(input:unknown)=>validatePath(input,false,false);
const noTags='Add at least one tag so parents can find this path.';
const shareMessages:Record<string,string>={'rootnest:share-blocked':'A Rootnest moderator stopped sharing this path, so it cannot be shared again.','rootnest:share-text':'Remove links, contact details or unkind words from the name and notes before sharing.','rootnest:share-lessons':'Every lesson must still be published in Explore before you can share this path.'};
async function shareProblems(client:PoolClient,revisionId:string,items:ParentStep[]){
  const problems=items.filter(step=>step.state!=='available').map(step=>`“${step.title}” isn’t in Explore right now (it may still be waiting for review). Replace or remove it to share.`);
  if(!(await client.query('SELECT jsonb_array_length(tags) AS n FROM path_revision WHERE id=$1',[revisionId])).rows[0].n)problems.push(noTags);
  if((await client.query('SELECT path_text_flagged($1) AS flagged',[revisionId])).rows[0].flagged)problems.push('The name or notes include a link, contact details or unkind words. Remove them to share.');
  return problems;
}
async function decide(client:PoolClient,action:string){await client.query("SELECT set_config('rootnest.path_decision',$1,true)",[JSON.stringify({action})]);}
async function publish(client:PoolClient,revisionId:string){
  if(!(await client.query('SELECT jsonb_array_length(tags) AS n FROM path_revision WHERE id=$1',[revisionId])).rows[0].n)throw new ContentError(noTags,409);
  await decide(client,'share');
  try{await client.query('SAVEPOINT share');await client.query("UPDATE path_revision SET status='approved',visibility='public' WHERE id=$1",[revisionId]);await client.query('RELEASE SAVEPOINT share');}
  catch(error){await client.query('ROLLBACK TO SAVEPOINT share');const message=typeof error==='object'&&error&&'message' in error?String(error.message):'';const known=Object.keys(shareMessages).find(key=>message.includes(key));if(known)throw new ContentError(shareMessages[known],409);throw error;}
}

export async function lessonOptions(pool:Pool,actor:string):Promise<{subjects:{id:string;name:string}[];lessons:LessonOption[]}>{return withContentActor(pool,actor,async client=>({
  subjects:(await client.query('SELECT id,name FROM subject ORDER BY name')).rows,lessons:await libraryLessons(client,actor),
}));}
export async function myPaths(pool:Pool,actor:string):Promise<ParentPathSummary[]>{return withContentActor(pool,actor,async client=>(await client.query(`SELECT DISTINCT ON (p.id) p.id,p.adapted_from_title,r.id AS revision_id,r.revision_number,r.title,r.age_min,r.age_max,r.created_at,s.name AS subject,
  EXISTS(SELECT FROM path_revision x WHERE x.path_id=p.id AND x.status='approved' AND x.visibility='public') AS shared,
  (SELECT count(*)::int FROM path_item i WHERE i.path_revision_id=r.id) AS lessons,coalesce((SELECT sum(l.minutes)::int FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id),0) AS minutes
  FROM learning_path p JOIN path_revision r ON r.path_id=p.id JOIN subject s ON s.id=p.subject_id WHERE p.owner_id=$1 AND p.kind='parent' AND p.removed_at IS NULL ORDER BY p.id,r.revision_number DESC`,[actor])).rows
  .map(row=>({pathId:row.id,revisionId:row.revision_id,revisionNumber:row.revision_number,title:row.title,subject:row.subject,ageMin:row.age_min,ageMax:row.age_max,lessons:row.lessons,minutes:row.minutes,updatedAt:new Date(row.created_at).toISOString(),adaptedFrom:row.adapted_from_title||null,shared:row.shared}))
  .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));}
export async function myPath(pool:Pool,actor:string,pathId:string):Promise<ParentPath|null>{return withContentActor(pool,actor,async client=>{
  const path=(await client.query("SELECT p.*,s.name AS subject FROM learning_path p JOIN subject s ON s.id=p.subject_id WHERE p.id=$1 AND p.owner_id=$2 AND p.kind='parent' AND p.removed_at IS NULL",[pathId,actor])).rows[0];if(!path)return null;
  const history=(await client.query("SELECT r.id,r.revision_number,r.created_at,r.status='approved' AND r.visibility='public' AS shared,(SELECT count(*)::int FROM path_item i WHERE i.path_revision_id=r.id) AS lessons FROM path_revision r WHERE r.path_id=$1 ORDER BY r.revision_number DESC LIMIT 30",[pathId])).rows;
  const latest=(await client.query('SELECT * FROM path_revision WHERE id=$1',[history[0].id])).rows[0],items=await steps(client,latest.id);
  const shared=(await client.query("SELECT id,revision_number FROM path_revision WHERE path_id=$1 AND status='approved' AND visibility='public' ORDER BY revision_number DESC LIMIT 1",[pathId])).rows[0];
  const source=path.adapted_from_path_id?(await client.query("SELECT title FROM path_revision WHERE path_id=$1 AND status='approved' AND visibility='public' ORDER BY revision_number DESC LIMIT 1",[path.adapted_from_path_id])).rows[0]:null;
  return {pathId,revisionId:latest.id,revisionNumber:latest.revision_number,title:latest.title,subject:path.subject,ageMin:latest.age_min,ageMax:latest.age_max,lessons:items.length,minutes:items.reduce((sum,step)=>sum+step.minutes,0),updatedAt:new Date(latest.created_at).toISOString(),
    adaptedFrom:path.adapted_from_title||null,adaptedFromParent:path.adapted_from_parent,adaptedFromHref:source?{title:source.title,pathId:path.adapted_from_path_id}:null,steps:items,shared:!!shared,
    share:{shared:!!shared,sharedRevisionId:shared?.id??null,sharedVersion:shared?.revision_number??null,blocked:path.share_blocked_at?(path.share_blocked_reason||'A moderator stopped sharing this path.'):null,problems:await shareProblems(client,latest.id,items)},
    document:{title:latest.title,description:latest.description,subjectId:path.subject_id,ageMin:latest.age_min,ageMax:latest.age_max,goal:latest.goal,prerequisites:latest.prerequisites,tags:latest.tags,revisionIds:items.map(step=>step.revisionId)},
    history:history.map(row=>({revisionId:row.id,revisionNumber:row.revision_number,createdAt:new Date(row.created_at).toISOString(),lessons:row.lessons,shared:row.shared}))};
});}
export async function createParentPath(pool:Pool,actor:string,input:unknown){const doc=parse(input);return withContentActor(pool,actor,async client=>{
  await reserve(client,actor);const lessons=await checkLessons(client,actor,null,doc);
  const pathId=(await client.query("INSERT INTO learning_path(owner_id,subject_id,kind) VALUES($1,$2,'parent') RETURNING id",[actor,doc.subjectId])).rows[0].id as string;
  return {pathId,revisionId:await writeRevision(client,pathId,1,doc,lessons)};
});}
// Copies any shared or curated published path; the copy is private until shared.
export async function adaptPath(pool:Pool,actor:string,sourceRevisionId:string){return withContentActor(pool,actor,async client=>{
  const source=(await client.query("SELECT r.*,p.subject_id,p.kind FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=$1 AND r.status='approved' AND r.visibility='public'",[sourceRevisionId])).rows[0];
  const items=source?(await client.query('SELECT lesson_id,lesson_revision_id FROM path_item WHERE path_revision_id=$1 ORDER BY position',[source.id])).rows:[];
  if(!source||!items.length)throw new ContentError('This learning path is not available to adapt.',404);
  await reserve(client,actor);
  const pathId=(await client.query("INSERT INTO learning_path(owner_id,subject_id,kind,adapted_from_path_id,adapted_from_revision_id,adapted_from_title,adapted_from_parent) VALUES($1,$2,'parent',$3,$4,$5,$6) RETURNING id",[actor,source.subject_id,source.path_id,source.id,source.title,source.kind==='parent'])).rows[0].id as string;
  const doc:PathDocument={title:source.title,description:source.description,subjectId:source.subject_id,ageMin:source.age_min,ageMax:source.age_max,goal:source.goal,prerequisites:source.prerequisites,tags:source.tags,revisionIds:items.map(item=>item.lesson_revision_id)};
  return {pathId,revisionId:await writeRevision(client,pathId,1,doc,new Map(items.map(item=>[item.lesson_revision_id,item.lesson_id])))};
});}
// While a path is shared, a new version is shared too when it can be; otherwise the
// last shared version stays public and the parent is told why.
async function keepShared(client:PoolClient,pathId:string,revisionId:string){
  if(!(await client.query("SELECT 1 FROM path_revision WHERE path_id=$1 AND status='approved' AND visibility='public' LIMIT 1",[pathId])).rowCount)return null;
  try{await publish(client,revisionId);return 'shared';}catch(error){if(error instanceof ContentError)return 'kept';throw error;}
}
export async function saveParentPath(pool:Pool,actor:string,pathId:string,input:unknown,baseRevisionId:unknown){const doc=parse(input);return withContentActor(pool,actor,async client=>{
  const {latest}=await lockOwn(client,actor,pathId);
  if(latest.id!==baseRevisionId)throw new ContentError('This path was saved somewhere else. Your changes are still here; reload to see the newest version.',409);
  const lessons=await checkLessons(client,actor,pathId,doc);
  await client.query('UPDATE learning_path SET subject_id=$2 WHERE id=$1 AND subject_id<>$2',[pathId,doc.subjectId]);
  const revisionId=await writeRevision(client,pathId,latest.revision_number+1,doc,lessons);
  return {pathId,revisionId,sharing:await keepShared(client,pathId,revisionId)};
});}
// "Use this version again": a new newest revision; lessons that became unavailable are left out.
export async function restoreParentRevision(pool:Pool,actor:string,pathId:string,revisionId:string,baseRevisionId:unknown){return withContentActor(pool,actor,async client=>{
  const {path,latest}=await lockOwn(client,actor,pathId);
  if(latest.id!==baseRevisionId)throw new ContentError('This path was saved somewhere else. Reload to see the newest version.',409);
  const old=(await client.query('SELECT * FROM path_revision WHERE id=$1 AND path_id=$2',[revisionId,pathId])).rows[0];if(!old)throw new ContentError('That version could not be found.',404);
  const all=await steps(client,old.id),usable=all.filter(step=>step.state!=='unavailable');
  if(!usable.length)throw new ContentError('None of the lessons in that version are available any more.',409);
  const doc:PathDocument={title:old.title,description:old.description,subjectId:path.subject_id,ageMin:old.age_min,ageMax:old.age_max,goal:old.goal,prerequisites:old.prerequisites,tags:old.tags,revisionIds:usable.map(step=>step.revisionId)};
  const next=await writeRevision(client,pathId,latest.revision_number+1,doc,new Map(usable.map(step=>[step.revisionId,step.lessonId])));
  return {pathId,revisionId:next,leftOut:all.length-usable.length,sharing:await keepShared(client,pathId,next)};
});}
export async function shareParentPath(pool:Pool,actor:string,pathId:string,baseRevisionId:unknown){return withContentActor(pool,actor,async client=>{
  const {latest}=await lockOwn(client,actor,pathId);
  if(latest.id!==baseRevisionId)throw new ContentError('This path was saved somewhere else. Reload, then share.',409);
  if(latest.status==='approved'&&latest.visibility==='public')return {pathId,revisionId:latest.id as string,shared:true};
  await publish(client,latest.id);return {pathId,revisionId:latest.id as string,shared:true};
});}
// Families who saved or planned a shared version keep it; nobody new can find it.
export async function stopSharingParentPath(pool:Pool,actor:string,pathId:string){return withContentActor(pool,actor,async client=>{
  await lockOwn(client,actor,pathId);await decide(client,'unshare');
  await client.query("UPDATE path_revision SET visibility='private' WHERE path_id=$1 AND status='approved' AND visibility='public'",[pathId]);return {pathId,shared:false};
});}
// A path that was ever shared keeps its published versions for the families using
// them, so it is unshared and removed from My paths instead of erased.
export async function deleteParentPath(pool:Pool,actor:string,pathId:string){try{return await withContentActor(pool,actor,async client=>{
  await lockOwn(client,actor,pathId);
  if((await client.query('SELECT 1 FROM curriculum_entry WHERE path_id=$1 LIMIT 1',[pathId])).rowCount)throw new ContentError("This path is in a child's plan. Remove it from the plan first, then delete it.",409);
  if((await client.query('SELECT 1 FROM path_revision WHERE path_id=$1 AND approved_at IS NOT NULL LIMIT 1',[pathId])).rowCount){
    await decide(client,'unshare');await client.query("UPDATE path_revision SET visibility='private' WHERE path_id=$1 AND status='approved' AND visibility='public'",[pathId]);
    await client.query('UPDATE learning_path SET removed_at=now() WHERE id=$1',[pathId]);return {deleted:true};
  }
  await client.query("DELETE FROM learning_path WHERE id=$1 AND owner_id=$2 AND kind='parent'",[pathId,actor]);return {deleted:true};
});}catch(error){if(typeof error==='object'&&error&&'code' in error&&error.code==='23503')throw new ContentError("This path is in a child's plan. Remove it from the plan first, then delete it.",409);throw error;}}
