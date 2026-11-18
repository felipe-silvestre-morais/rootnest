import type {Pool,PoolClient} from 'pg';
import {ContentError,validateLesson,assetIds,lessonTypes,type LessonDocument} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {latestDecision} from '../editorial/service';
import {signAssetLink} from '../media/links';
import {readAuthConfig} from '@/config/auth';

export async function assertAdmin(client:PoolClient){
  if(!(await client.query('SELECT app_is_admin() AS allowed')).rows[0].allowed) throw new ContentError('Administrator access is required.',403);
}
// Admins, or the author of the lesson that owns this revision (a parent, Spec 20).
export async function assertEditor(client:PoolClient,revisionId:string){
  if(!(await client.query('SELECT app_is_admin() OR EXISTS(SELECT FROM lesson_revision r WHERE r.id=$1 AND owns_lesson(r.lesson_id)) AS allowed',[revisionId])).rows[0].allowed) throw new ContentError('This lesson could not be found.',404);
}
// Lesson Studio list. studio_lessons (migration 0044) does the search, filters, counts and paging in one indexed query.
export const studioStates=['all','review','changes','draft','private','published','rejected','withdrawn'] as const;
export type StudioState=typeof studioStates[number];
export const studioSorts=['recent','oldest','title'] as const;
export const studioMakers=['ai','team','parent'] as const;
export type StudioQuery={q:string;state:StudioState;subject:string|null;topic:string|null;age:number|null;kind:string|null;made:string|null;sort:typeof studioSorts[number];page:number};
export type StudioLesson={id:string;lessonId:string;title:string;description:string;state:Exclude<StudioState,'all'>;subject:string;subjectIcon:string|null;topic:string;ageMin:number;ageMax:number;activityType:string;minutes:number;
  origin:string;contributed:boolean;premium:boolean;updatedAt:string;pages:number;pageAsset:string|null;missingImages:boolean;paths:number;image:string|null};
export const studioPageSize=24;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Anything unexpected in the address falls back to the default rather than failing.
export function studioQuery(input:Record<string,string|string[]|undefined>):StudioQuery{
  const one=(key:string)=>{const value=input[key];return (Array.isArray(value)?value[0]:value)?.trim()??'';};
  const pick=<T extends string>(value:string,allowed:readonly T[],fallback:T)=>(allowed as readonly string[]).includes(value)?value as T:fallback;
  const age=Number(one('age')),page=Number(one('page'));
  return {q:one('q').slice(0,100),state:pick(one('state'),studioStates,'all'),subject:/^[\w-]{1,64}$/.test(one('subject'))?one('subject'):null,topic:uuidPattern.test(one('topic'))?one('topic'):null,
    age:Number.isInteger(age)&&age>=3&&age<=13?age:null,kind:one('type') in lessonTypes?one('type'):null,made:pick(one('made'),[...studioMakers,''],'')||null,sort:pick(one('sort'),studioSorts,'recent'),
    page:Number.isInteger(page)&&page>=1&&page<=10000?page:1};
}
export async function searchStudio(pool:Pool,actor:string,query:StudioQuery){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  const result=(await client.query('SELECT studio_lessons($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS result',[query.q,query.state,query.subject,query.topic,query.age,query.kind,query.made,query.sort,studioPageSize,(query.page-1)*studioPageSize])).rows[0].result;
  const counts=result.counts as Partial<Record<StudioState,number>>,all=Object.values(counts).reduce((sum,n)=>sum+(n??0),0);
  // Page 1 as the small preview copy, through a signed link; the media route accepts links up to 60 seconds ahead.
  const secret=readAuthConfig(process.env).secret,expires=Math.floor(Date.now()/1000)+60;
  const ids=(result.items as {lessonId:string}[]).map(item=>item.lessonId),premium=new Set((await client.query('SELECT id FROM lesson WHERE id=ANY($1::uuid[]) AND premium',[ids])).rows.map(row=>row.id as string));
  const items=(result.items as Omit<StudioLesson,'image'|'premium'>[]).map(item=>({...item,premium:premium.has(item.lessonId),image:item.pageAsset?`/api/media/${item.pageAsset}/file?variant=preview&expires=${expires}&signature=${signAssetLink(secret,item.pageAsset,'preview',actor,expires)}`:null}));
  return {items,counts:{...counts,all} as Record<StudioState,number>};
});}
// Topics are public; parents choose one for their own lessons too.
export async function listTopics(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{return (await client.query('SELECT t.id,t.title,s.id AS "subjectId",s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id ORDER BY s.name,t.title')).rows;});}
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
// The read-aloud script of an AI lesson. Only administrators keep one; for anyone else it is left as it is.
async function writeNarration(client:PoolClient,id:string,doc:LessonDocument){
  if(doc.narration===undefined) return;
  await client.query("INSERT INTO lesson_narration(revision_id,script) SELECT $1,$2 WHERE app_is_admin() ON CONFLICT(revision_id) DO UPDATE SET script=EXCLUDED.script,updated_at=now() WHERE lesson_narration.script<>EXCLUDED.script",[id,doc.narration]);
}
export async function insertRevision(client:PoolClient,lessonId:string,number:number,doc:LessonDocument,legacyPages:LegacyPage[]=[],legacyAssetIds:string[]=[]){
  const row=(await client.query(`INSERT INTO lesson_revision(lesson_id,revision_number,title,description,age_min,age_max,difficulty,objectives,prerequisites,parent_guidance,answers,minutes,activity_type,tags)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,[lessonId,number,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.difficulty,JSON.stringify(doc.objectives),JSON.stringify(doc.prerequisites),doc.parentGuidance,JSON.stringify(doc.answers),doc.minutes,doc.activityType,JSON.stringify(doc.tags??[])])).rows[0];
  await writePages(client,row.id,doc,legacyPages,legacyAssetIds);await writeNarration(client,row.id,doc);return {lessonId,revisionId:row.id as string,editVersion:0};
}
export const parentLessonsFree='Lessons made by parents are always free.';
export async function createLesson(pool:Pool,actor:string,input:unknown,origin:'platform'|'ai'='platform'){
  const doc=validateLesson(input);
  return withContentActor(pool,actor,async client=>{await assertAdmin(client);
    const lesson=(await client.query("INSERT INTO lesson(owner_id,primary_topic_id,origin,premium) VALUES($1,$2,$3,$4) RETURNING id",[actor,doc.topicId,origin,doc.premium===true])).rows[0];
    return insertRevision(client,lesson.id,1,doc);
  });
}
export async function readLesson(client:PoolClient,id:string){
  // Save and copy take this same identity lock before touching revision children.
  // Hold a shared lock across the reads so metadata and pages form one snapshot.
  const identity=(await client.query('SELECT lesson_id FROM lesson_revision WHERE id=$1',[id])).rows[0];
  if(!identity) throw new ContentError('This lesson could not be found.',404);
  await client.query('SELECT id FROM lesson WHERE id=$1 FOR SHARE',[identity.lesson_id]);
  const row=(await client.query(`SELECT r.*,l.primary_topic_id,l.origin,l.premium,l.contributed,(SELECT g.id FROM generation_request g WHERE g.revision_id=r.id OR g.revision_id IN (SELECT id FROM lesson_revision WHERE lesson_id=r.lesson_id) ORDER BY g.created_at LIMIT 1) AS ai_request_id
    FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1`,[id])).rows[0];
  if(!row) throw new ContentError('This lesson could not be found.',404);
  const records=(await client.query('SELECT page_number,asset_id,alt_text,orientation,content FROM lesson_page WHERE revision_id=$1 ORDER BY page_number',[id])).rows;
  const pages=records.length?records.map(page=>({assetId:page.asset_id??'',alt:page.alt_text})):[{assetId:'',alt:''}];
  const legacyPages:LegacyPage[]=records.filter(page=>!page.asset_id).map(page=>({pageNumber:page.page_number,orientation:page.orientation,content:page.content}));
  const legacyAssetIds:string[]=legacyPages.length?(await client.query(`SELECT DISTINCT a.asset_id FROM revision_asset a JOIN lesson_page p ON p.revision_id=a.revision_id CROSS JOIN LATERAL jsonb_array_elements(p.content->'blocks') b WHERE p.revision_id=$1 AND p.asset_id IS NULL AND b->>'type'='illustration' AND b->>'assetId'=a.asset_id::text`,[id])).rows.map(row=>row.asset_id):[];
  const document:LessonDocument={title:row.title,description:row.description,topicId:row.primary_topic_id,ageMin:row.age_min,ageMax:row.age_max,difficulty:row.difficulty,minutes:row.minutes,activityType:row.activity_type,objectives:row.objectives,prerequisites:row.prerequisites,parentGuidance:row.parent_guidance,answers:row.answers,tags:row.tags,pages,premium:row.premium as boolean};
  const narration=(await client.query('SELECT script,audio_key IS NOT NULL AS has_audio,audio_script IS NOT DISTINCT FROM script AS fresh,audio_created_at,audio_mismatch FROM lesson_narration WHERE revision_id=$1',[id])).rows[0];
  if(row.origin==='ai')document.narration=narration?.script??'';
  const audio=narration?.has_audio?{fresh:narration.fresh as boolean,createdAt:narration.audio_created_at as string,mismatch:!!narration.audio_mismatch}:null;
  const decision=await latestDecision(client,id);
  // An approved lesson is changed in place, by administrators only; reviewers see who changed it.
  const live=!!row.approved_at&&(await client.query('SELECT app_is_admin() AS admin')).rows[0].admin as boolean;
  const changes=row.approved_at?(await client.query(`SELECT c.fields,c.created_at,c.actor_id=app_actor() AS by_me FROM lesson_change c WHERE c.lesson_id=$1 ORDER BY c.created_at DESC LIMIT 20`,[row.lesson_id])).rows as {fields:string[];created_at:string;by_me:boolean}[]:[];
  return {revisionId:id,lessonId:row.lesson_id as string,editVersion:row.edit_version as number,status:row.status as string,visibility:row.visibility as string,frozen:!!row.approved_at,live,origin:row.origin as string,contributed:row.contributed as boolean,aiRequestId:row.ai_request_id as string|null,decision:decision as {action:string;reason:string;created_at:string}|null,document,audio,changes,legacyPages,legacyAssetIds};
}
// The parts of a lesson a live change touched, in the words the change log shows.
const changeLabels:[keyof LessonDocument|'ages',string][]=[['title','title'],['description','summary'],['topicId','topic'],['ages','ages'],['difficulty','difficulty'],['minutes','time'],['activityType','lesson type'],['objectives','learning goals'],['tags','tags'],['prerequisites','what to know first'],['pages','pages'],['parentGuidance','parent guidance'],['answers','answers'],['narration','read-aloud script'],['premium','access']];
function changedParts(before:LessonDocument,after:LessonDocument){
  const same=(key:keyof LessonDocument|'ages')=>key==='ages'?before.ageMin===after.ageMin&&before.ageMax===after.ageMax:JSON.stringify(before[key]??null)===JSON.stringify(after[key]??null);
  return changeLabels.filter(([key])=>!same(key)).map(([,label])=>label);
}
export async function getLesson(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await assertEditor(client,id);return {...await readLesson(client,id),actorId:actor};});}
export async function saveLesson(pool:Pool,actor:string,id:string,input:unknown,editVersion:number){
  const doc=validateLesson(input);
  if(!Number.isInteger(editVersion)||editVersion<0) throw new ContentError('Reload the lesson before saving.');
  return withContentActor(pool,actor,async client=>{await assertEditor(client,id);
    const row=(await client.query('SELECT r.lesson_id,l.origin,l.premium,l.contributed FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1',[id])).rows[0];
    if(!row) throw new ContentError('This lesson could not be found.',404);
    await client.query('SELECT id FROM lesson WHERE id=$1 FOR UPDATE',[row.lesson_id]);
    const revision=(await client.query('SELECT * FROM lesson_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];
    const live=!!revision.approved_at;
    if(live){
      // Approved lessons change in place, straight away, and only by an administrator. They must stay complete.
      await assertAdmin(client);
      if(!doc.pages.length||doc.pages.some(page=>!page.assetId||!page.alt.trim())) throw new ContentError('A published lesson needs a picture and a description on every page.');
      if(!doc.objectives.length) throw new ContentError('A published lesson needs at least one learning goal.');
      const paths=(await client.query(`SELECT DISTINCT p.title FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id WHERE i.lesson_id=$1 AND p.status='approved' AND (p.age_min<$2 OR p.age_max>$3) ORDER BY p.title`,[row.lesson_id,doc.ageMin,doc.ageMax])).rows;
      if(paths.length) throw new ContentError(`These learning paths need this lesson to cover their ages: ${paths.map(path=>`“${path.title}”`).join(', ')}. Keep the ages wide enough, or change the paths first.`,409);
      await client.query("SELECT set_config('entrello.live_edit','on',true)");
    }else if(revision.status!=='draft') throw new ContentError(revision.status==='pending'?'This lesson is waiting for review. Return it to draft to edit it.':'This lesson can no longer be edited. Duplicate it as a new lesson to rework it.',409);
    if(revision.edit_version!==editVersion) throw new ContentError('Someone saved a newer version. Your changes are still here; copy them before reloading.',409);
    const before=live?(await readLesson(client,id)).document:null;
    // Free or premium is the admin's choice; parents' lessons are always free. Leaving it out keeps it.
    doc.premium??=row.premium as boolean;
    if(doc.premium!==row.premium){
      if(doc.premium&&row.contributed) throw new ContentError(parentLessonsFree);
      await assertAdmin(client);await client.query('UPDATE lesson SET premium=$2 WHERE id=$1',[row.lesson_id,doc.premium]);
    }
    await client.query('UPDATE lesson SET primary_topic_id=$2 WHERE id=$1 AND primary_topic_id<>$2',[row.lesson_id,doc.topicId]);
    await client.query(`UPDATE lesson_revision SET title=$2,description=$3,age_min=$4,age_max=$5,difficulty=$6,objectives=$7,prerequisites=$8,parent_guidance=$9,answers=$10,minutes=$11,activity_type=$12,tags=$13,edit_version=edit_version+1,updated_at=now() WHERE id=$1`,[id,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.difficulty,JSON.stringify(doc.objectives),JSON.stringify(doc.prerequisites),doc.parentGuidance,JSON.stringify(doc.answers),doc.minutes,doc.activityType,JSON.stringify(doc.tags??[])]);
    await writePages(client,id,doc);
    if(row.origin==='ai')await writeNarration(client,id,doc);
    if(before){const fields=changedParts(before,doc);if(fields.length)await client.query('INSERT INTO lesson_change(lesson_id,actor_id,fields) VALUES($1,$2,$3)',[row.lesson_id,actor,JSON.stringify(fields)]);}
    return {revisionId:id,editVersion:editVersion+1};
  });
}
// A new draft lesson made from any lesson the actor can edit; the original stays as it is.
export async function duplicateLesson(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{await assertEditor(client,id);
  const source=await readLesson(client,id),admin=(await client.query('SELECT app_is_admin() AS admin')).rows[0].admin as boolean;
  const origin=admin?(source.origin==='human'?'platform':source.origin):'human';
  const lesson=(await client.query('INSERT INTO lesson(owner_id,primary_topic_id,origin,premium) VALUES($1,$2,$3,$4) RETURNING id',[actor,source.document.topicId,origin,admin&&!!source.document.premium])).rows[0];
  const created=await insertRevision(client,lesson.id,1,source.document,source.legacyPages,source.legacyAssetIds);
  // Verification sources carry forward; the new lesson is reviewed again before approval.
  await client.query('INSERT INTO revision_source(revision_id,title,url,note,added_by) SELECT $1,title,url,note,added_by FROM revision_source WHERE revision_id=$2 ORDER BY created_at',[created.revisionId,id]);
  return created;
});}
// An administrator deletes a Entrello lesson that was never published: a draft, or one a reviewer rejected. Parents'
// lessons stay theirs to delete (Spec 20). Returns the stored read-aloud files so the caller can remove them.
export async function deleteDraftLesson(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  const row=(await client.query('SELECT l.id,l.contributed,r.status FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1 FOR UPDATE OF l',[id])).rows[0];
  if(!row) throw new ContentError('This lesson could not be found.',404);
  if(row.contributed) throw new ContentError('This lesson belongs to a parent. Reject it or ask for changes instead.',409);
  if((await client.query('SELECT FROM lesson_revision WHERE lesson_id=$1 AND approved_at IS NOT NULL LIMIT 1',[row.id])).rowCount) throw new ContentError('This lesson has been published, so it cannot be deleted. Withdraw it instead.',409);
  if(row.status==='pending') throw new ContentError('This lesson is waiting for review. Return it to draft, then delete it.',409);
  const paths=(await client.query('SELECT DISTINCT p.title FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id JOIN lesson_revision r ON r.id=i.lesson_revision_id WHERE r.lesson_id=$1 ORDER BY p.title',[row.id])).rows;
  if(paths.length) throw new ContentError(`Remove this lesson from these learning paths first: ${paths.map(path=>`“${path.title}”`).join(', ')}.`,409);
  const audio=(await client.query('SELECT n.audio_key FROM lesson_narration n JOIN lesson_revision r ON r.id=n.revision_id WHERE r.lesson_id=$1 AND n.audio_key IS NOT NULL',[row.id])).rows.map(item=>item.audio_key as string);
  await client.query('DELETE FROM curriculum_entry WHERE lesson_id=$1',[row.id]);
  await client.query('DELETE FROM lesson WHERE id=$1',[row.id]);
  return {deleted:true,audio};
});}
