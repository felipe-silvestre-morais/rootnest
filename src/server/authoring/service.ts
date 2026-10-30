import type {Pool,PoolClient} from 'pg';
import {ContentError,validateLesson,assetIds,type LessonDocument} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {latestDecision} from '../editorial/service';

export async function assertAdmin(client:PoolClient){
  if(!(await client.query('SELECT app_is_admin() AS allowed')).rows[0].allowed) throw new ContentError('Administrator access is required.',403);
}
// Admins, or the author of the lesson that owns this revision (a parent, Spec 20).
export async function assertEditor(client:PoolClient,revisionId:string){
  if(!(await client.query('SELECT app_is_admin() OR EXISTS(SELECT FROM lesson_revision r WHERE r.id=$1 AND owns_lesson(r.lesson_id)) AS allowed',[revisionId])).rows[0].allowed) throw new ContentError('This lesson could not be found.',404);
}
export async function listLessons(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  return (await client.query(`SELECT r.id,r.lesson_id,r.title,r.age_min,r.age_max,r.status,r.revision_number,r.created_at,s.name AS subject
    FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
    ORDER BY r.created_at DESC,r.revision_number DESC LIMIT 100`)).rows;
});}
// Topics are public; parents choose one for their own lessons too.
export async function listTopics(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{return (await client.query('SELECT t.id,t.title,s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id ORDER BY s.name,t.title')).rows;});}
type LegacyPage={pageNumber:number;orientation:string;content:Record<string,unknown>};
async function writePages(client:PoolClient,id:string,doc:LessonDocument,legacyPages:LegacyPage[]=[],legacyAssetIds:string[]=[]){
  await client.query(`INSERT INTO legacy_page_archive(revision_id,pages)
    SELECT $1,jsonb_agg(jsonb_build_object('pageNumber',page_number,'orientation',orientation,'content',content) ORDER BY page_number)
    FROM lesson_page WHERE revision_id=$1 AND asset_id IS NULL HAVING count(*)>0 ON CONFLICT DO NOTHING`,[id]);
  await client.query(`INSERT INTO legacy_archive_asset(revision_id,asset_id)
    SELECT DISTINCT $1::uuid,a.asset_id FROM revision_asset a JOIN lesson_page p ON p.revision_id=a.revision_id
    CROSS JOIN LATERAL jsonb_array_elements(p.content->'blocks') b
    WHERE p.revision_id=$1 AND p.asset_id IS NULL AND b->>'type'='illustration' AND b->>'assetId'=a.asset_id::text
    ON CONFLICT DO NOTHING`,[id]);
  await client.query('DELETE FROM lesson_page WHERE revision_id=$1',[id]);
  await client.query('DELETE FROM revision_asset WHERE revision_id=$1',[id]);
  for(const asset of new Set([...assetIds(doc),...legacyAssetIds])) await client.query('INSERT INTO revision_asset(revision_id,asset_id) VALUES($1,$2)',[id,asset]);
  for(const [index,page] of doc.pages.entries()){
    const legacy=legacyPages.find(item=>item.pageNumber===index+1);
    if(legacy)await client.query('INSERT INTO lesson_page(revision_id,page_number,orientation,content) VALUES($1,$2,$3,$4)',[id,index+1,legacy.orientation,JSON.stringify(legacy.content)]);
    else if(page.assetId) await client.query("INSERT INTO lesson_page(revision_id,page_number,asset_id,alt_text,content) VALUES($1,$2,$3,$4,'{}')",[id,index+1,page.assetId,page.alt]);
  }
}
export async function insertRevision(client:PoolClient,lessonId:string,number:number,doc:LessonDocument,legacyPages:LegacyPage[]=[],legacyAssetIds:string[]=[]){
  const row=(await client.query(`INSERT INTO lesson_revision(lesson_id,revision_number,title,description,age_min,age_max,difficulty,objectives,prerequisites,parent_guidance,answers,minutes,activity_type,tags)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,[lessonId,number,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.difficulty,JSON.stringify(doc.objectives),JSON.stringify(doc.prerequisites),doc.parentGuidance,JSON.stringify(doc.answers),doc.minutes,doc.activityType,JSON.stringify(doc.tags??[])])).rows[0];
  await writePages(client,row.id,doc,legacyPages,legacyAssetIds);return {lessonId,revisionId:row.id as string,editVersion:0};
}
export async function createLesson(pool:Pool,actor:string,input:unknown,origin:'platform'|'ai'='platform'){
  const doc=validateLesson(input);
  return withContentActor(pool,actor,async client=>{await assertAdmin(client);
    const lesson=(await client.query("INSERT INTO lesson(owner_id,primary_topic_id,origin) VALUES($1,$2,$3) RETURNING id",[actor,doc.topicId,origin])).rows[0];
    return insertRevision(client,lesson.id,1,doc);
  });
}
export async function readLesson(client:PoolClient,id:string){
  // Save and copy take this same identity lock before touching revision children.
  // Hold a shared lock across the reads so metadata and pages form one snapshot.
  const identity=(await client.query('SELECT lesson_id FROM lesson_revision WHERE id=$1',[id])).rows[0];
  if(!identity) throw new ContentError('This lesson could not be found.',404);
  await client.query('SELECT id FROM lesson WHERE id=$1 FOR SHARE',[identity.lesson_id]);
  const row=(await client.query(`SELECT r.*,l.primary_topic_id,l.origin,(SELECT g.id FROM generation_request g WHERE g.revision_id=r.id OR g.revision_id IN (SELECT id FROM lesson_revision WHERE lesson_id=r.lesson_id) ORDER BY g.created_at LIMIT 1) AS ai_request_id
    FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1`,[id])).rows[0];
  if(!row) throw new ContentError('This lesson could not be found.',404);
  const records=(await client.query('SELECT page_number,asset_id,alt_text,orientation,content FROM lesson_page WHERE revision_id=$1 ORDER BY page_number',[id])).rows;
  const pages=records.length?records.map(page=>({assetId:page.asset_id??'',alt:page.alt_text})):[{assetId:'',alt:''}];
  const legacyPages:LegacyPage[]=records.filter(page=>!page.asset_id).map(page=>({pageNumber:page.page_number,orientation:page.orientation,content:page.content}));
  const legacyAssetIds:string[]=legacyPages.length?(await client.query(`SELECT DISTINCT a.asset_id FROM revision_asset a JOIN lesson_page p ON p.revision_id=a.revision_id CROSS JOIN LATERAL jsonb_array_elements(p.content->'blocks') b WHERE p.revision_id=$1 AND p.asset_id IS NULL AND b->>'type'='illustration' AND b->>'assetId'=a.asset_id::text`,[id])).rows.map(row=>row.asset_id):[];
  const document:LessonDocument={title:row.title,description:row.description,topicId:row.primary_topic_id,ageMin:row.age_min,ageMax:row.age_max,difficulty:row.difficulty,minutes:row.minutes,activityType:row.activity_type,objectives:row.objectives,prerequisites:row.prerequisites,parentGuidance:row.parent_guidance,answers:row.answers,tags:row.tags,pages};
  const history=(await client.query('SELECT id,revision_number,status FROM lesson_revision WHERE lesson_id=$1 ORDER BY revision_number DESC',[row.lesson_id])).rows;
  const decision=await latestDecision(client,id);
  return {revisionId:id,lessonId:row.lesson_id as string,revisionNumber:row.revision_number as number,editVersion:row.edit_version as number,status:row.status as string,frozen:!!row.approved_at,origin:row.origin as string,aiRequestId:row.ai_request_id as string|null,decision:decision as {action:string;reason:string;created_at:string}|null,document,history,legacyPages,legacyAssetIds};
}
export async function getLesson(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await assertEditor(client,id);return {...await readLesson(client,id),actorId:actor};});}
export async function saveLesson(pool:Pool,actor:string,id:string,input:unknown,editVersion:number){
  const doc=validateLesson(input);
  if(!Number.isInteger(editVersion)||editVersion<0) throw new ContentError('Reload the lesson before saving.');
  return withContentActor(pool,actor,async client=>{await assertEditor(client,id);
    const row=(await client.query('SELECT r.lesson_id FROM lesson_revision r WHERE r.id=$1',[id])).rows[0];
    if(!row) throw new ContentError('This lesson could not be found.',404);
    await client.query('SELECT id FROM lesson WHERE id=$1 FOR UPDATE',[row.lesson_id]);
    const revision=(await client.query('SELECT * FROM lesson_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(revision.approved_at||revision.status!=='draft') throw new ContentError('This revision is read-only. Create a new draft revision to edit it.',409);
    if(revision.edit_version!==editVersion) throw new ContentError('Someone saved a newer version. Your changes are still here; copy them before reloading.',409);
    await client.query('UPDATE lesson SET primary_topic_id=$2 WHERE id=$1 AND primary_topic_id<>$2',[row.lesson_id,doc.topicId]);
    await client.query(`UPDATE lesson_revision SET title=$2,description=$3,age_min=$4,age_max=$5,difficulty=$6,objectives=$7,prerequisites=$8,parent_guidance=$9,answers=$10,minutes=$11,activity_type=$12,tags=$13,edit_version=edit_version+1 WHERE id=$1`,[id,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.difficulty,JSON.stringify(doc.objectives),JSON.stringify(doc.prerequisites),doc.parentGuidance,JSON.stringify(doc.answers),doc.minutes,doc.activityType,JSON.stringify(doc.tags??[])]);
    await writePages(client,id,doc);return {revisionId:id,editVersion:editVersion+1};
  });
}
export async function copyRevision(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await assertEditor(client,id);
  const identity=(await client.query('SELECT lesson_id FROM lesson_revision WHERE id=$1',[id])).rows[0];
  if(!identity) throw new ContentError('This lesson could not be found.',404);
  await client.query('SELECT id FROM lesson WHERE id=$1 FOR UPDATE',[identity.lesson_id]);
  const source=await readLesson(client,id);
  const next=(await client.query('SELECT coalesce(max(revision_number),0)+1 AS next FROM lesson_revision WHERE lesson_id=$1',[source.lessonId])).rows[0].next;
  const created=await insertRevision(client,source.lessonId,next,source.document,source.legacyPages,source.legacyAssetIds);
  // Verification sources carry forward; the new draft is reviewed again before approval.
  await client.query('INSERT INTO revision_source(revision_id,title,url,note,added_by) SELECT $1,title,url,note,added_by FROM revision_source WHERE revision_id=$2 ORDER BY created_at',[created.revisionId,id]);
  return created;
});}
