import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {validatePath,type PathDocument} from '@/features/paths/document';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {assertReviewer} from '../editorial/service';
export type PathItem={lessonId:string;revisionId:string;title:string;description:string;subject:string;subjectIcon:string|null;contributed:boolean;ageMin:number;ageMax:number;minutes:number;activityType:string;pages:number;ratingAverage:number|null;ratings:number;position:number};
export type PathView={pathId:string;revisionId:string;revisionNumber:number;title:string;description:string;subjectId:string;subject:string;subjectIcon:string|null;ageMin:number;ageMax:number;goal:string;prerequisites:string[];tags:string[];minutes:number;items:PathItem[];ratingAverage:number|null;ratings:number;byParent:boolean;creator:{name:string;slug:string}|null};
export type PathSource='rootnest'|'parents';
export type PathFilters={age?:number|null;subject?:string|null;from?:PathSource|null;tag?:string|null;q?:string};
const base=`SELECT r.*,p.subject_id,p.kind,p.owner_id,s.name AS subject,s.icon AS subject_icon FROM path_revision r JOIN learning_path p ON p.id=r.path_id JOIN subject s ON s.id=p.subject_id`;
// The current public revision of each path, for browsing and matching.
const LATEST=`SELECT DISTINCT ON(r.path_id) r.*,p.subject_id,p.kind FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.status='approved' AND r.visibility='public' ORDER BY r.path_id,r.revision_number DESC`;
async function pathItems(client:PoolClient,id:string):Promise<PathItem[]>{return (await client.query(`SELECT i.lesson_id AS "lessonId",i.lesson_revision_id AS "revisionId",r.title,r.description,s.name AS subject,s.icon AS "subjectIcon",l.contributed,r.age_min AS "ageMin",r.age_max AS "ageMax",r.minutes,r.activity_type AS "activityType",(SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id) AS pages,rs.average AS rating_average,coalesce(rs.total,0) AS ratings,i.position FROM path_item i JOIN lesson_revision r ON r.id=i.lesson_revision_id JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id LEFT JOIN LATERAL rating_summary('lesson',i.lesson_id) rs ON true WHERE i.path_revision_id=$1 ORDER BY i.position`,[id])).rows.map(({rating_average,...row})=>({...row,ratingAverage:rating_average==null?null:Number(rating_average)}));}
async function view(client:PoolClient,id:string):Promise<PathView|null>{
  const row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];if(!row)return null;
  const items=await pathItems(client,id),count=(await client.query('SELECT count(*)::int AS n FROM path_item WHERE path_revision_id=$1',[id])).rows[0].n;
  if(items.length!==count)return null;
  const rating=(await client.query("SELECT average,total FROM rating_summary('path',$1)",[row.path_id])).rows[0];
  // Spec 20: credit a parent's public creator name, if they chose one.
  const creator=row.kind==='parent'&&row.owner_id?(await client.query('SELECT name,slug FROM creator_profile WHERE user_id=$1 AND public AND hidden_at IS NULL',[row.owner_id])).rows[0]??null:null;
  return {pathId:row.path_id,revisionId:row.id,revisionNumber:row.revision_number,title:row.title,description:row.description,subjectId:row.subject_id,subject:row.subject,subjectIcon:row.subject_icon??null,ageMin:row.age_min,ageMax:row.age_max,goal:row.goal,prerequisites:row.prerequisites,tags:row.tags,minutes:items.reduce((sum,item)=>sum+item.minutes,0),items,ratingAverage:rating?.average==null?null:Number(rating.average),ratings:rating?.total??0,byParent:row.kind==='parent',creator};
}
export async function publicPath(pool:Pool,id:string){return withContentActor(pool,null,async client=>{const revision=(await client.query('SELECT id FROM path_revision WHERE path_id=$1 AND status=\'approved\' AND visibility=\'public\' ORDER BY revision_number DESC LIMIT 1',[id])).rows[0];return revision?view(client,revision.id):null;});}
export async function readablePath(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{const row=(await client.query("SELECT status FROM path_revision WHERE id=$1 AND status='approved'",[id])).rows[0];return row?view(client,id):null;});}
// Shared parent paths (Spec 16) appear alongside curated ones; `from` narrows by source.
export async function browsePaths(pool:Pool,filters:PathFilters={}){return withContentActor(pool,null,async client=>{
  const q=filters.q?`%${filters.q.replace(/[\\%_]/g,'\\$&')}%`:null;
  const rows=(await client.query(`SELECT latest.id FROM (${LATEST}) latest WHERE ($1::int IS NULL OR latest.age_min<=$1 AND latest.age_max>=$1) AND ($2::text IS NULL OR latest.subject_id=$2) AND ($3::text IS NULL OR latest.kind=$3) AND ($4::text IS NULL OR latest.tags?$4)
    AND ($5::text IS NULL OR latest.title ILIKE $5 OR latest.description ILIKE $5 OR latest.goal ILIKE $5 OR EXISTS(SELECT FROM jsonb_array_elements_text(latest.tags) tag WHERE tag ILIKE $5)) LIMIT 200`,[filters.age??null,filters.subject??null,filters.from==='parents'?'parent':filters.from==='rootnest'?'curated':null,filters.tag??null,q])).rows;
  const result:PathView[]=[];for(const row of rows){const path=await view(client,row.id);if(path)result.push(path);}return result.sort((a,b)=>Number(a.byParent)-Number(b.byParent));
});}
// The public paths whose current version includes a lesson, Rootnest's own first.
export async function pathsWithLesson(pool:Pool,lessonId:string,limit=6){return withContentActor(pool,null,async client=>{
  const rows=(await client.query(`SELECT latest.id FROM (${LATEST}) latest WHERE EXISTS(SELECT 1 FROM path_item i WHERE i.path_revision_id=latest.id AND i.lesson_id=$1) ORDER BY latest.kind,latest.id LIMIT $2`,[lessonId,limit])).rows;
  const result:PathView[]=[];for(const row of rows){const path=await view(client,row.id);if(path)result.push(path);}return result;
});}
// "You might also like": public paths sharing a tag or the subject, scored like related lessons.
export async function relatedPaths(pool:Pool,path:Pick<PathView,'pathId'|'tags'|'subjectId'|'ageMin'|'ageMax'>,limit=3){return withContentActor(pool,null,async client=>{
  const shared='(SELECT count(*)::int FROM jsonb_array_elements_text(latest.tags) tag WHERE tag=ANY($2::text[]))';
  const rows=(await client.query(`SELECT latest.id FROM (${LATEST}) latest LEFT JOIN LATERAL rating_summary('path',latest.path_id) rs ON true WHERE latest.path_id<>$1 AND (${shared}>0 OR latest.subject_id=$3)
    ORDER BY ${shared}*3+(latest.subject_id=$3)::int*2+(latest.age_min<=$5 AND latest.age_max>=$4)::int*2 DESC,rs.average DESC NULLS LAST,latest.id LIMIT $6`,[path.pathId,path.tags,path.subjectId,path.ageMin,path.ageMax,limit])).rows;
  const result:PathView[]=[];for(const row of rows){const item=await view(client,row.id);if(item)result.push(item);}return result;
});}
export async function adminPaths(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{await assertReviewer(client);return (await client.query(`${base} WHERE p.kind='curated' ORDER BY r.created_at DESC,r.revision_number DESC LIMIT 100`)).rows;});}
export async function pathOptions(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);const subjects=(await client.query('SELECT id,name FROM subject ORDER BY name')).rows;
  const lessons=(await client.query(`SELECT r.id,r.lesson_id,r.title,r.revision_number,r.age_min,r.age_max,s.name AS subject FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id WHERE r.status='approved' AND r.visibility='public' ORDER BY r.title,r.revision_number DESC LIMIT 500`)).rows;return {subjects,lessons};
});}
async function dependencies(client:PoolClient,doc:PathDocument){
  const rows=(await client.query("SELECT id,lesson_id,age_min,age_max FROM lesson_revision WHERE id=ANY($1::uuid[]) AND status='approved' AND visibility='public' ORDER BY id FOR SHARE",[doc.revisionIds])).rows;
  if(rows.length!==doc.revisionIds.length)throw new ContentError('Choose published, approved lessons. One of these lessons is no longer available.',409);
  if(new Set(rows.map(row=>row.lesson_id)).size!==rows.length)throw new ContentError('Use each lesson only once, even if another revision exists.');
  if(rows.some(row=>row.age_min>doc.ageMin||row.age_max<doc.ageMax))throw new ContentError('Every lesson must cover the whole age range of this path. Adjust the path ages or choose another lesson.');return rows;
}
async function writeItems(client:PoolClient,id:string,doc:PathDocument){const rows=await dependencies(client,doc);await client.query('DELETE FROM path_item WHERE path_revision_id=$1',[id]);for(const [index,revision] of doc.revisionIds.entries())await client.query('INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,$4)',[id,rows.find(row=>row.id===revision)!.lesson_id,revision,index+1]);}
async function insert(client:PoolClient,pathId:string,number:number,doc:PathDocument){const revision=(await client.query('INSERT INTO path_revision(path_id,revision_number,title,description,age_min,age_max,goal,prerequisites,tags) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[pathId,number,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.goal,JSON.stringify(doc.prerequisites),JSON.stringify(doc.tags??[])])).rows[0];await writeItems(client,revision.id,doc);return {pathId,revisionId:revision.id as string,editVersion:0};}
export async function createPath(pool:Pool,actor:string,input:unknown){const doc=validatePath(input);return withContentActor(pool,actor,async client=>{await assertAdmin(client);const path=(await client.query('INSERT INTO learning_path(owner_id,subject_id) VALUES($1,$2) RETURNING id',[actor,doc.subjectId])).rows[0];return insert(client,path.id,1,doc);});}
export async function getAdminPath(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);let row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];if(!row)throw new ContentError('This path could not be found.',404);
  await client.query('SELECT id FROM learning_path WHERE id=$1 FOR SHARE',[row.path_id]);
  row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];
  const data=await view(client,id);if(!data)throw new ContentError('This path includes unavailable content. Create a new draft and replace it.',409);
  const document:PathDocument={title:data.title,description:data.description,subjectId:data.subjectId,ageMin:data.ageMin,ageMax:data.ageMax,goal:data.goal,prerequisites:data.prerequisites,tags:data.tags,revisionIds:data.items.map(item=>item.revisionId)};
  const history=(await client.query('SELECT id,revision_number,status,visibility FROM path_revision WHERE path_id=$1 ORDER BY revision_number DESC',[row.path_id])).rows;
  const events=(await client.query('SELECT action,reason,created_at FROM path_event WHERE path_id=$1 ORDER BY created_at DESC LIMIT 30',[row.path_id])).rows;
  return {document,revisionId:id,pathId:row.path_id as string,editVersion:row.edit_version as number,status:row.status as string,visibility:row.visibility as string,revisionNumber:row.revision_number as number,history,events};
});}
export async function savePath(pool:Pool,actor:string,id:string,input:unknown,version:number){const doc=validatePath(input);if(!Number.isInteger(version)||version<0)throw new ContentError('Reload the path before saving.');return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);const identity=(await client.query('SELECT path_id FROM path_revision WHERE id=$1',[id])).rows[0];if(!identity)throw new ContentError('This path could not be found.',404);
  await client.query('SELECT id FROM learning_path WHERE id=$1 FOR UPDATE',[identity.path_id]);
  const row=(await client.query('SELECT * FROM path_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(row.status!=='draft'||row.edit_version!==version)throw new ContentError('This path changed or is read-only. Your text is still here; reload or create a new revision.',409);
  await client.query('UPDATE learning_path SET subject_id=$2 WHERE id=$1 AND subject_id<>$2',[row.path_id,doc.subjectId]);
  await client.query('UPDATE path_revision SET title=$2,description=$3,age_min=$4,age_max=$5,goal=$6,prerequisites=$7,tags=$8,edit_version=edit_version+1 WHERE id=$1',[id,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.goal,JSON.stringify(doc.prerequisites),JSON.stringify(doc.tags??[])]);await writeItems(client,id,doc);return {revisionId:id,editVersion:version+1};
});}
export async function copyPathRevision(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);let row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];if(!row)throw new ContentError('Path not found.',404);await client.query('SELECT id FROM learning_path WHERE id=$1 FOR UPDATE',[row.path_id]);row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];
  const items=await pathItems(client,id);const doc={title:row.title,description:row.description,subjectId:row.subject_id,ageMin:row.age_min,ageMax:row.age_max,goal:row.goal,prerequisites:row.prerequisites,tags:row.tags,revisionIds:items.map(item=>item.revisionId)};
  // Copies remain editable even if a pinned lesson has retired; it must be replaced before publishing.
  const n=(await client.query('SELECT max(revision_number)+1 AS n FROM path_revision WHERE path_id=$1',[row.path_id])).rows[0].n;
  const next=(await client.query('INSERT INTO path_revision(path_id,revision_number,title,description,age_min,age_max,goal,prerequisites,tags) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[row.path_id,n,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.goal,JSON.stringify(doc.prerequisites),JSON.stringify(doc.tags)])).rows[0];
  await client.query('INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) SELECT $1,lesson_id,lesson_revision_id,position FROM path_item WHERE path_revision_id=$2',[next.id,id]);return {pathId:row.path_id as string,revisionId:next.id as string,editVersion:0};
});}
export async function decidePath(pool:Pool,actor:string,id:string,body:{action?:unknown;checklist?:unknown;reason?:unknown}){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);const row=(await client.query('SELECT * FROM path_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw new ContentError('This path could not be found.',404);
  const action=body.action,reason=typeof body.reason==='string'?body.reason.trim():'';if(reason.length>2000)throw new ContentError('Keep the reason under 2,000 characters.');
  if(!['publish','unpublish','withdraw'].includes(String(action)))throw new ContentError('Choose a path publication action.');
  if(action!=='publish'&&!reason)throw new ContentError('Explain why this path is being removed.');
  if(action==='publish'){const checklist=body.checklist as Record<string,unknown>|undefined;if(!checklist||['sequence','ageFit','goal'].some(key=>checklist[key]!==true))throw new ContentError('Confirm the sequence, age fit and learning goal before publishing.');if(row.status==='approved'&&row.visibility==='public')throw new ContentError('This path is already published.',409);if(!row.tags.length)throw new ContentError('Add at least one tag so parents can find this path.');}
  else if(row.status!=='approved')throw new ContentError('Only approved paths can be removed from publication.',409);
  await client.query("SELECT set_config('rootnest.path_decision',$1,true)",[JSON.stringify({action,reason,checklist:body.checklist??{}})]);
  await client.query('UPDATE path_revision SET status=$2,visibility=$3 WHERE id=$1',[id,action==='withdraw'?'withdrawn':'approved',action==='publish'?'public':row.visibility==='public'&&action==='unpublish'?'private':row.visibility]);
});}
