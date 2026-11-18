import type {Pool,PoolClient} from 'pg';
import {ContentError,lessonTypes} from '@/features/authoring/document';
import {difficulties,plannedDetails,plannedPrompt,validatePath,validatePlanned,type PathDocument,type PlannedInput,type PlannedOptions,type PlannedPages} from '@/features/paths/document';
import type {AiConfig} from '@/config/ai';
import type {Outline} from '../ai/outline';
import {createGenerationRequest} from '../ai/service';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {assertReviewer,setPublished,submitForReview} from '../editorial/service';
import {signAssetLink} from '../media/links';
import {readAuthConfig} from '@/config/auth';
import {exploreOrder,isRecent,orderForExplore,stepTag,type CardTag} from '@/features/catalogue/explore-order';
import {favouriteRating,isFavourite} from '@/features/community/reviews';
export type PathItem={lessonId:string;revisionId:string;title:string;description:string;subject:string;subjectIcon:string|null;contributed:boolean;premium:boolean;ageMin:number;ageMax:number;minutes:number;activityType:string;pages:number;ratingAverage:number|null;ratings:number;position:number};
export type PathView={pathId:string;revisionId:string;premium:boolean;title:string;description:string;subjectId:string;subject:string;subjectIcon:string|null;ageMin:number;ageMax:number;goal:string;prerequisites:string[];tags:string[];minutes:number;items:PathItem[];ratingAverage:number|null;ratings:number;byParent:boolean;creator:{name:string;slug:string}|null;publishedAt:string|null;coverAssetId:string|null;tag?:CardTag|null;step?:number|null};
export type PathSource='entrello'|'parents';
// requestStatus comes from the lesson's latest AI request and draftStatus from its draft's review; approvedRevisionId is set once a reviewer
// approves the lesson, and publishedRevisionId once it is also public and can join the path.
export type PlannedLesson={id:string;title:string;description:string;position:number;topicId:string|null;requestId:string|null;requestStatus:string|null;draftRevisionId:string|null;draftStatus:string|null;approvedRevisionId:string|null;publishedRevisionId:string|null}&PlannedOptions&PlannedPages;
export type PathFilters={age?:number|null;subject?:string|null;from?:PathSource|null;tag?:string|null;q?:string};
const base=`SELECT r.*,p.subject_id,p.kind,p.owner_id,p.premium,s.name AS subject,s.icon AS subject_icon FROM path_revision r JOIN learning_path p ON p.id=r.path_id JOIN subject s ON s.id=p.subject_id`;
// The current public revision of each path, for browsing and matching.
const LATEST=`SELECT DISTINCT ON(r.path_id) r.*,p.subject_id,p.kind FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.status='approved' AND r.visibility='public' ORDER BY r.path_id,r.revision_number DESC`;
// Path revisions are read in batches: each row is checked by row security, so one query per path made Explore take seconds.
async function views(client:PoolClient,ids:string[]):Promise<PathView[]>{
  if(!ids.length)return [];
  const rows=(await client.query(`${base} WHERE r.id=ANY($1::uuid[])`,[ids])).rows;
  const items=new Map<string,PathItem[]>(),counts=new Map<string,number>();
  for(const {path_revision_id,rating_average,...row} of (await client.query(`SELECT i.path_revision_id,i.lesson_id AS "lessonId",i.lesson_revision_id AS "revisionId",r.title,r.description,s.name AS subject,s.icon AS "subjectIcon",l.contributed,l.premium,r.age_min AS "ageMin",r.age_max AS "ageMax",r.minutes,r.activity_type AS "activityType",(SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id) AS pages,rs.average AS rating_average,coalesce(rs.total,0) AS ratings,i.position FROM path_item i JOIN lesson_revision r ON r.id=i.lesson_revision_id JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id LEFT JOIN LATERAL rating_summary('lesson',i.lesson_id) rs ON true WHERE i.path_revision_id=ANY($1::uuid[]) ORDER BY i.path_revision_id,i.position`,[ids])).rows)
    items.set(path_revision_id,[...items.get(path_revision_id)??[],{...row,ratingAverage:rating_average==null?null:Number(rating_average)}]);
  for(const row of (await client.query('SELECT path_revision_id,count(*)::int AS n FROM path_item WHERE path_revision_id=ANY($1::uuid[]) GROUP BY path_revision_id',[ids])).rows)counts.set(row.path_revision_id,row.n);
  const ratings=new Map((await client.query("SELECT p.id,rs.average,rs.total FROM unnest($1::uuid[]) p(id) LEFT JOIN LATERAL rating_summary('path',p.id) rs ON true",[rows.map(row=>row.path_id)])).rows.map(row=>[row.id as string,row]));
  // Spec 20: credit a parent's public creator name, if they chose one.
  const owners=rows.filter(row=>row.kind==='parent'&&row.owner_id).map(row=>row.owner_id);
  const creators=new Map(owners.length?(await client.query('SELECT user_id,name,slug FROM creator_profile WHERE user_id::text=ANY($1::text[]) AND public AND hidden_at IS NULL',[owners])).rows.map(({user_id,...creator})=>[user_id as string,creator as {name:string;slug:string}]):[]);
  const byId=new Map(rows.map(row=>[row.id as string,row]));
  return ids.flatMap(id=>{
    const row=byId.get(id),list=items.get(id)??[];
    // A path with a lesson the reader cannot see is left out.
    if(!row||list.length!==(counts.get(id)??0))return [];
    const rating=ratings.get(row.path_id),creator=row.kind==='parent'&&row.owner_id?creators.get(row.owner_id)??null:null;
    return [{pathId:row.path_id,revisionId:row.id,title:row.title,description:row.description,subjectId:row.subject_id,subject:row.subject,subjectIcon:row.subject_icon??null,ageMin:row.age_min,ageMax:row.age_max,goal:row.goal,prerequisites:row.prerequisites,tags:row.tags,minutes:list.reduce((sum,item)=>sum+item.minutes,0),items:list,ratingAverage:rating?.average==null?null:Number(rating.average),ratings:rating?.total??0,byParent:row.kind==='parent',premium:row.premium===true,creator,publishedAt:row.approved_at??null,coverAssetId:row.cover_asset_id??null}];
  });
}
async function view(client:PoolClient,id:string):Promise<PathView|null>{return (await views(client,[id]))[0]??null;}
export {view as pathView,views as pathViews};
// The current public revision of each path, for cards elsewhere (such as blog posts); paths no longer public are left out.
export async function currentPathViews(client:PoolClient,pathIds:string[]){
  if(!pathIds.length)return [];
  return views(client,(await client.query(`SELECT latest.id FROM (${LATEST}) latest WHERE latest.path_id=ANY($1::uuid[])`,[pathIds])).rows.map(row=>row.id as string));
}
export async function publicPath(pool:Pool,id:string){return withContentActor(pool,null,async client=>{const revision=(await client.query('SELECT id FROM path_revision WHERE path_id=$1 AND status=\'approved\' AND visibility=\'public\' ORDER BY revision_number DESC LIMIT 1',[id])).rows[0];return revision?view(client,revision.id):null;});}
export async function readablePath(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{const row=(await client.query("SELECT status FROM path_revision WHERE id=$1 AND status='approved'",[id])).rows[0];return row?view(client,id):null;});}
// Shared parent paths (Spec 16) appear alongside curated ones; `from` narrows by source.
function pathMatches(filters:PathFilters){
  const q=filters.q?`%${filters.q.replace(/[\\%_]/g,'\\$&')}%`:null;
  return {sql:`($1::int IS NULL OR latest.age_min<=$1 AND latest.age_max>=$1) AND ($2::text IS NULL OR latest.subject_id=$2) AND ($3::text IS NULL OR latest.kind=$3) AND ($4::text IS NULL OR latest.tags?$4)
    AND ($5::text IS NULL OR latest.title ILIKE $5 OR latest.description ILIKE $5 OR latest.goal ILIKE $5 OR EXISTS(SELECT FROM jsonb_array_elements_text(latest.tags) tag WHERE tag ILIKE $5))`,values:[filters.age??null,filters.subject??null,filters.from==='parents'?'parent':filters.from==='entrello'?'curated':null,filters.tag??null,q]};
}
// What a parent's saved paths say about them, for step 4 of the Explore order (saves are private, so read as the parent).
export type PathTaste={pathIds:string[];tags:string[];subjectIds:string[]};
export async function pathTaste(pool:Pool,parentId:string):Promise<PathTaste>{return withContentActor(pool,parentId,async client=>{
  const rows=(await client.query('SELECT b.path_id,r.tags,p.subject_id FROM saved_path b JOIN path_revision r ON r.id=b.revision_id JOIN learning_path p ON p.id=b.path_id WHERE b.user_id=$1',[parentId])).rows;
  return {pathIds:rows.map(row=>row.path_id),tags:[...new Set(rows.flatMap(row=>row.tags as string[]))],subjectIds:[...new Set(rows.map(row=>row.subject_id as string))]};
});}
// A search keeps Entrello's paths first; plain browsing follows the Explore order (features/catalogue/explore-order).
export async function browsePaths(pool:Pool,filters:PathFilters={},taste:PathTaste|null=null){return withContentActor(pool,null,async client=>{
  const match=pathMatches(filters),rows=(await client.query(`SELECT latest.id FROM (${LATEST}) latest WHERE ${match.sql} LIMIT 200`,match.values)).rows;
  const result=await views(client,rows.map(row=>row.id));
  const activity=new Map((await client.query("SELECT path_id,activity FROM recent_path_activity(now()-make_interval(days=>$1))",[exploreOrder.hotDays])).rows.map(row=>[row.path_id as string,Number(row.activity)]));
  const facts=(path:PathView)=>{const isNew=!path.byParent&&isRecent(path.publishedAt,exploreOrder.newDays),hot=activity.get(path.pathId)??0;
    const similarity=!taste||taste.pathIds.includes(path.pathId)?0:path.tags.filter(tag=>taste.tags.includes(tag)).length*3+Number(taste.subjectIds.includes(path.subjectId));
    return {id:path.pathId,isNew,activity:hot,similarity,communityPick:path.byParent&&isRecent(path.publishedAt,exploreOrder.communityDays)&&isFavourite(path.ratingAverage,path.ratings),
      rating:path.ratings>=favouriteRating.ratings?path.ratingAverage:null,publishedAt:path.publishedAt?new Date(path.publishedAt).getTime():0};};
  if(filters.q)return result.sort((a,b)=>Number(a.byParent)-Number(b.byParent));
  return orderForExplore(result,facts).map(({item,step})=>({...item,tag:stepTag(step),step}));
});}
// For the Explore tab while lessons are showing: paths with an unavailable lesson are left out, as above.
export async function countPaths(pool:Pool,filters:PathFilters={}){return withContentActor(pool,null,async client=>{
  const match=pathMatches(filters);return (await client.query(`SELECT count(*)::int AS n FROM (${LATEST}) latest WHERE ${match.sql} AND can_read_path_revision(latest.id)`,match.values)).rows[0].n as number;
});}
// The public paths whose current version includes a lesson, Entrello's own first.
export async function pathsWithLesson(pool:Pool,lessonId:string,limit=6){return withContentActor(pool,null,async client=>{
  const rows=(await client.query(`SELECT latest.id FROM (${LATEST}) latest WHERE EXISTS(SELECT 1 FROM path_item i WHERE i.path_revision_id=latest.id AND i.lesson_id=$1) ORDER BY latest.kind,latest.id LIMIT $2`,[lessonId,limit])).rows;
  return views(client,rows.map(row=>row.id));
});}
// "You might also like": public paths sharing a tag or the subject, scored like related lessons.
export async function relatedPaths(pool:Pool,path:Pick<PathView,'pathId'|'tags'|'subjectId'|'ageMin'|'ageMax'>,limit=3){return withContentActor(pool,null,async client=>{
  const shared='(SELECT count(*)::int FROM jsonb_array_elements_text(latest.tags) tag WHERE tag=ANY($2::text[]))';
  const rows=(await client.query(`SELECT latest.id FROM (${LATEST}) latest LEFT JOIN LATERAL rating_summary('path',latest.path_id) rs ON true WHERE latest.path_id<>$1 AND (${shared}>0 OR latest.subject_id=$3)
    ORDER BY ${shared}*3+(latest.subject_id=$3)::int*2+(latest.age_min<=$5 AND latest.age_max>=$4)::int*2 DESC,rs.average DESC NULLS LAST,latest.id LIMIT $6`,[path.pathId,path.tags,path.subjectId,path.ageMin,path.ageMax,limit])).rows;
  return views(client,rows.map(row=>row.id));
});}
export const workshopStates=['all','draft','waiting','problem','published','private','withdrawn'] as const;
export type WorkshopState=typeof workshopStates[number];
export const workshopSorts=['recent','oldest','title'] as const,workshopSizes=['small','medium','large'] as const,workshopNeeds=['planned','broken'] as const,workshopMade=['entrello','parent'] as const;
export type WorkshopQuery={q:string;state:WorkshopState;subject:string|null;age:number|null;size:typeof workshopSizes[number]|null;needs:typeof workshopNeeds[number]|null;made:typeof workshopMade[number]|null;sort:typeof workshopSorts[number];page:number};
export type WorkshopPath={id:string;pathId:string;title:string;premium:boolean;description:string;state:Exclude<WorkshopState,'all'>;subject:string;subjectIcon:string|null;ageMin:number;ageMax:number;updatedAt:string;problem:string;byParent:boolean;parentName:string;
  lessons:number;minutes:number;planned:number;notGenerated:number;inReview:number;broken:number;families:number;ai:boolean;images:string[]};
export const workshopPageSize=24;
// Anything unexpected in the address falls back to the default rather than failing.
export function workshopQuery(input:Record<string,string|string[]|undefined>):WorkshopQuery{
  const one=(key:string)=>{const value=input[key];return (Array.isArray(value)?value[0]:value)?.trim()??'';};
  const pick=<T extends string>(value:string,allowed:readonly T[])=>(allowed as readonly string[]).includes(value)?value as T:null;
  const age=Number(one('age')),page=Number(one('page'));
  return {q:one('q').slice(0,100),state:pick(one('state'),workshopStates)??'all',subject:/^[\w-]{1,64}$/.test(one('subject'))?one('subject'):null,age:Number.isInteger(age)&&age>=3&&age<=13?age:null,
    size:pick(one('size'),workshopSizes),needs:pick(one('needs'),workshopNeeds),made:pick(one('made'),workshopMade),sort:pick(one('sort'),workshopSorts)??'recent',page:Number.isInteger(page)&&page>=1&&page<=10000?page:1};
}
// The path workshop list (migration 0046): one call for the counts and one page of curated paths,
// each with the page 1 preview of its first lessons through signed links.
export async function searchWorkshop(pool:Pool,actor:string,query:WorkshopQuery){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);
  const result=(await client.query('SELECT workshop_paths($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS result',[query.q,query.state,query.subject,query.age,query.size,query.needs,query.made,query.sort,workshopPageSize,(query.page-1)*workshopPageSize])).rows[0].result;
  const counts=result.counts as Partial<Record<WorkshopState,number>>,all=Object.values(counts).reduce((sum,n)=>sum+(n??0),0);
  // The media route accepts links up to 60 seconds ahead.
  const secret=readAuthConfig(process.env).secret,expires=Math.floor(Date.now()/1000)+60,link=(asset:string)=>`/api/media/${asset}/file?variant=preview&expires=${expires}&signature=${signAssetLink(secret,asset,'preview',actor,expires)}`;
  const ids=(result.items as {pathId:string}[]).map(item=>item.pathId),premium=new Set((await client.query('SELECT id FROM learning_path WHERE id=ANY($1::uuid[]) AND premium',[ids])).rows.map(row=>row.id as string));
  const items=(result.items as (Omit<WorkshopPath,'images'|'premium'>&{pageAssets:string[]})[]).map(({pageAssets,...item})=>({...item,premium:premium.has(item.pathId),images:pageAssets.map(link)}));
  return {items:items as WorkshopPath[],counts:{...counts,all} as Record<WorkshopState,number>};
});}
// The path editor's choices: subjects, and the topics that have published lessons for the lesson search.
export async function pathOptions(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);const subjects=(await client.query('SELECT id,name FROM subject ORDER BY name')).rows as {id:string;name:string}[];
  const topics=(await client.query(`SELECT t.id,t.title,t.subject_id AS "subjectId" FROM topic t WHERE EXISTS(SELECT FROM lesson l JOIN lesson_revision r ON r.lesson_id=l.id WHERE l.primary_topic_id=t.id AND r.status='approved' AND r.visibility='public') ORDER BY t.title`)).rows as {id:string;title:string;subjectId:string}[];
  const published=(await client.query("SELECT count(DISTINCT lesson_id)::int AS n FROM lesson_revision WHERE status='approved' AND visibility='public'")).rows[0].n as number;
  return {subjects,topics,published};
});}
// Add existing lessons: published lessons by words, subject, topic, type, difficulty and the path's ages, newest first.
export const PATH_LESSON_PAGE=20;
export type PathLessonQuery={q:string;subject:string|null;topic:string|null;type:keyof typeof lessonTypes|null;difficulty:(typeof difficulties)[number]|null;ageMin:number|null;ageMax:number|null;offset:number};
export type PathLessonResult={id:string;lesson_id:string;title:string;premium:boolean;description:string;revision_number:number;age_min:number;age_max:number;subject:string;topic:string;activity_type:string;difficulty:string;published_at:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Unknown or malformed values are dropped. Ages are kept only as a valid pair, so the search finds lessons that fit the whole range.
export function pathLessonQuery(params:Record<string,string|undefined>):PathLessonQuery{
  const one=(key:string)=>(params[key]??'').trim(),age=(key:string)=>{const n=Number(one(key));return one(key)&&Number.isInteger(n)&&n>=3&&n<=13?n:null;};
  let ageMin=age('ageMin'),ageMax=age('ageMax');if(ageMin===null||ageMax===null||ageMin>ageMax)ageMin=ageMax=null;
  const offset=Number(one('offset')),type=one('type'),difficulty=one('difficulty');
  return {q:one('q').slice(0,100),subject:/^[\w-]{1,64}$/.test(one('subject'))?one('subject'):null,topic:uuid.test(one('topic'))?one('topic'):null,
    type:Object.hasOwn(lessonTypes,type)?type as PathLessonQuery['type']:null,difficulty:(difficulties as readonly string[]).includes(difficulty)?difficulty as PathLessonQuery['difficulty']:null,
    ageMin,ageMax,offset:Number.isInteger(offset)&&offset>=0&&offset<=10000?offset:0};
}
export async function searchPathLessons(pool:Pool,actor:string,query:PathLessonQuery){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);
  const values:unknown[]=[],where:string[]=[],add=(sql:string,value:unknown)=>{values.push(value);where.push(sql.replaceAll('?',`$${values.length}`));};
  if(query.subject)add('t.subject_id=?',query.subject);
  if(query.topic)add('t.id=?::uuid',query.topic);
  if(query.type)add('c.activity_type=?',query.type);
  if(query.difficulty)add('c.difficulty=?',query.difficulty);
  if(query.ageMin!==null)add('c.age_min<=?',query.ageMin);
  if(query.ageMax!==null)add('c.age_max>=?',query.ageMax);
  // Every word must appear in the title, summary, tags, topic or subject.
  for(const word of query.q.split(/\s+/).filter(Boolean).slice(0,8))add("concat_ws(' ',c.title,c.description,c.tags::text,t.title,s.name) ILIKE ?",`%${word.replace(/[\\%_]/g,match=>`\\${match}`)}%`);
  values.push(PATH_LESSON_PAGE+1,query.offset);
  const rows=(await client.query(`SELECT c.id,c.lesson_id,c.title,c.description,c.revision_number,c.age_min,c.age_max,l.premium,s.name AS subject,t.title AS topic,c.activity_type,c.difficulty,c.approved_at AS published_at,count(*) OVER()::int AS total
    FROM (SELECT DISTINCT ON (r.lesson_id) r.* FROM lesson_revision r WHERE r.status='approved' AND r.visibility='public' ORDER BY r.lesson_id,r.revision_number DESC) c
    JOIN lesson l ON l.id=c.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
    ${where.length?`WHERE ${where.join(' AND ')}`:''} ORDER BY c.approved_at DESC NULLS LAST,c.created_at DESC,c.id LIMIT $${values.length-1} OFFSET $${values.length}`,values)).rows;
  const total=(rows[0]?.total as number|undefined)??0;for(const row of rows)delete row.total;
  return {total,items:rows.slice(0,PATH_LESSON_PAGE) as PathLessonResult[],more:rows.length>PATH_LESSON_PAGE};
});}
// keep: lessons already in the path that may stay even if they are not published (a parent's own lessons).
async function dependencies(client:PoolClient,doc:PathDocument,keep:string[]=[]){
  const rows=(await client.query("SELECT id,lesson_id,age_min,age_max FROM lesson_revision WHERE id=ANY($1::uuid[]) AND ((status='approved' AND visibility='public') OR id=ANY($2::uuid[])) ORDER BY id FOR SHARE",[doc.revisionIds,keep])).rows;
  if(rows.length!==doc.revisionIds.length)throw new ContentError('Choose published, approved lessons. One of these lessons is no longer available.',409);
  if(new Set(rows.map(row=>row.lesson_id)).size!==rows.length)throw new ContentError('Use each lesson only once.');
  if(rows.some(row=>row.age_min>doc.ageMin||row.age_max<doc.ageMax))throw new ContentError('Every lesson must cover the whole age range of this path. Adjust the path ages or choose another lesson.');return rows;
}
async function writeItems(client:PoolClient,id:string,doc:PathDocument,keep:string[]=[]){const rows=await dependencies(client,doc,keep);await client.query('DELETE FROM path_item WHERE path_revision_id=$1',[id]);for(const [index,revision] of doc.revisionIds.entries())await client.query('INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,$4)',[id,rows.find(row=>row.id===revision)!.lesson_id,revision,index+1]);}
async function insert(client:PoolClient,pathId:string,number:number,doc:PathDocument){const revision=(await client.query('INSERT INTO path_revision(path_id,revision_number,title,description,age_min,age_max,goal,prerequisites,tags) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[pathId,number,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.goal,JSON.stringify(doc.prerequisites),JSON.stringify(doc.tags??[])])).rows[0];await writeItems(client,revision.id,doc);return {pathId,revisionId:revision.id as string,editVersion:0};}
export const parentPathsFree='Paths made by parents are always free.';
export async function createPath(pool:Pool,actor:string,input:unknown,plannedInput?:unknown){const planned=validatePlanned(plannedInput,Array.isArray((input as PathDocument|null)?.revisionIds)?(input as PathDocument).revisionIds.length:0),doc=validatePath(input,false,true,planned.length?0:1);return withContentActor(pool,actor,async client=>{await assertAdmin(client);const path=(await client.query('INSERT INTO learning_path(owner_id,subject_id,premium) VALUES($1,$2,$3) RETURNING id',[actor,doc.subjectId,doc.premium===true])).rows[0];const result=await insert(client,path.id,1,doc);await writePlanned(client,path.id,planned);return result;});}
async function plannedLessons(client:PoolClient,pathId:string):Promise<PlannedLesson[]>{return (await client.query(`SELECT p.id,p.title,p.description,p.position,p.topic_id AS "topicId",p.request_id AS "requestId",p.activity_style AS "activityStyle",p.difficulty,p.paper_size AS "paperSize",p.orientation,p.page_count AS "pageCount",p.page_one AS "pageOne",p.page_two_activity AS "pageTwoActivity",p.page_two_idea AS "pageTwoIdea",p.image_style AS "imageStyle",p.text_amount AS "textAmount",p.sections,g.status AS "requestStatus",g.revision_id AS "draftRevisionId",dr.status AS "draftStatus",
  (SELECT r.id FROM lesson_revision r WHERE r.lesson_id=dr.lesson_id AND r.status='approved' ORDER BY r.revision_number DESC LIMIT 1) AS "approvedRevisionId",
  (SELECT r.id FROM lesson_revision r WHERE r.lesson_id=(SELECT d.lesson_id FROM lesson_revision d WHERE d.id=g.revision_id) AND r.status='approved' AND r.visibility='public' ORDER BY r.revision_number DESC LIMIT 1) AS "publishedRevisionId"
  FROM path_planned_lesson p LEFT JOIN generation_request g ON g.id=p.request_id LEFT JOIN lesson_revision dr ON dr.id=g.revision_id WHERE p.path_id=$1 ORDER BY p.position`,[pathId])).rows;}
// The lesson studio's choices and pages of a planned lesson, in column order.
const plannedColumns='activity_style,difficulty,paper_size,orientation,page_count,page_one,page_two_activity,page_two_idea,image_style,text_amount,sections';
const plannedValues=(item:PlannedOptions&PlannedPages)=>[item.activityStyle,item.difficulty,item.paperSize,item.orientation,item.pageCount,item.pageOne,item.pageTwoActivity,item.pageTwoIdea,item.imageStyle,item.textAmount,item.sections];
// Keeps each planned lesson's link to its AI request; new ones share the topic the path was planned for.
async function writePlanned(client:PoolClient,pathId:string,planned:PlannedInput[]){
  const topic=(await client.query('SELECT topic_id FROM path_planned_lesson WHERE path_id=$1 AND topic_id IS NOT NULL ORDER BY position LIMIT 1',[pathId])).rows[0]?.topic_id??null;
  await client.query('DELETE FROM path_planned_lesson WHERE path_id=$1 AND NOT id=ANY($2::uuid[])',[pathId,planned.flatMap(item=>item.id?[item.id]:[])]);
  for(const [index,item] of planned.entries()){
    const values=plannedValues(item);
    const updated=item.id?(await client.query(`UPDATE path_planned_lesson SET title=$3,description=$4,position=$5,(${plannedColumns})=ROW($6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) WHERE id=$1 AND path_id=$2`,[item.id,pathId,item.title,item.description,index+1,...values])).rowCount:0;
    if(!updated)await client.query(`INSERT INTO path_planned_lesson(path_id,position,title,description,topic_id,${plannedColumns}) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,[pathId,index+1,item.title,item.description,topic,...values]);
  }
}
// The AI path pipeline's last step: a private draft path with no lessons yet, only planned ones.
export async function createPlannedPath(pool:Pool,actor:string,request:{subjectId:string;topicId:string;ageMin:number;ageMax:number},outline:Outline){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);const path=(await client.query('INSERT INTO learning_path(owner_id,subject_id) VALUES($1,$2) RETURNING id',[actor,request.subjectId])).rows[0];
  const doc:PathDocument={title:outline.path.title,description:outline.path.description,subjectId:request.subjectId,ageMin:request.ageMin,ageMax:request.ageMax,goal:outline.path.goal,prerequisites:outline.path.prerequisites??[],tags:outline.path.tags,revisionIds:[]};
  const result=await insert(client,path.id,1,doc);
  for(const [index,lesson] of outline.lessons.entries())await client.query(`INSERT INTO path_planned_lesson(path_id,position,title,description,topic_id,${plannedColumns}) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,[path.id,index+1,lesson.title,lesson.description,request.topicId,...plannedValues(plannedDetails(lesson))]);
  return result;
});}
// What the AI lesson form needs to generate one planned lesson: the path's ages and topic, and where the lesson sits.
export async function getPlannedLesson(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  const row=(await client.query(`SELECT p.*,(SELECT count(*)::int FROM path_planned_lesson o WHERE o.path_id=p.path_id) AS planned_total,t.title AS topic,t.subject_id FROM path_planned_lesson p LEFT JOIN topic t ON t.id=p.topic_id WHERE p.id=$1`,[id])).rows[0];
  if(!row)throw new ContentError('This planned lesson could not be found. It may have been added to the path already.',404);
  const revision=(await client.query('SELECT r.id,r.title,r.age_min,r.age_max,p.subject_id FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.path_id=$1 ORDER BY r.revision_number DESC LIMIT 1',[row.path_id])).rows[0];
  const lessons=(await client.query('SELECT count(*)::int AS n FROM path_item WHERE path_revision_id=$1',[revision.id])).rows[0].n as number;
  const earlier=[...(await client.query('SELECT r.title FROM path_item i JOIN lesson_revision r ON r.id=i.lesson_revision_id WHERE i.path_revision_id=$1 ORDER BY i.position',[revision.id])).rows,...(await client.query('SELECT title FROM path_planned_lesson WHERE path_id=$1 AND position<$2 ORDER BY position',[row.path_id,row.position])).rows].map(item=>item.title as string);
  return {id:row.id as string,title:row.title as string,description:row.description as string,number:lessons+row.position as number,total:lessons+row.planned_total as number,earlier,
    activityStyle:row.activity_style,difficulty:row.difficulty,paperSize:row.paper_size,orientation:row.orientation,pageCount:row.page_count as 1|2,pageOne:row.page_one as string,pageTwoActivity:row.page_two_activity,pageTwoIdea:row.page_two_idea as string,imageStyle:row.image_style,textAmount:row.text_amount,sections:row.sections,requestId:row.request_id as string|null,topicId:row.topic_id as string|null,topic:row.topic as string|null,subjectId:(row.subject_id??revision.subject_id) as string,ageMin:revision.age_min as number,ageMax:revision.age_max as number,pathTitle:revision.title as string,pathRevisionId:revision.id as string};
});}
// Generate lesson on the path page: the planned lesson already holds every choice the lesson studio would ask for.
export async function generatePlannedLesson(pool:Pool,actor:string,config:AiConfig,id:string){
  const planned=await getPlannedLesson(pool,actor,id);
  if(!planned.topicId)throw new ContentError('This planned lesson has no topic. Open it in the lesson studio to choose one.',409);
  if(planned.requestId){const status=await withContentActor(pool,actor,async client=>(await client.query('SELECT g.status,g.revision_id,r.status AS lesson_status FROM generation_request g LEFT JOIN lesson_revision r ON r.id=g.revision_id WHERE g.id=$1',[planned.requestId])).rows[0]);
    if(status&&['queued','running'].includes(status.status))throw new ContentError('This lesson is already being created.',409);
    if(status?.status==='ready_for_review'&&status.revision_id&&status.lesson_status!=='rejected')throw new ContentError('This lesson already has a draft. Open the draft to review it.',409);}
  return createGenerationRequest(pool,actor,config,{topicId:planned.topicId,ageMin:planned.ageMin,ageMax:planned.ageMax,difficulty:planned.difficulty,activityStyle:planned.activityStyle,paperSize:planned.paperSize,orientation:planned.orientation,goal:plannedPrompt(planned),notes:'',plannedLessonId:planned.id,imageStyle:planned.imageStyle,textAmount:planned.textAmount,sections:planned.sections,
    pageCount:planned.pageCount,...(planned.pageOne?{pageOne:planned.pageOne}:{}),...(planned.pageCount===2?{pageTwo:{activity:planned.pageTwoActivity??'hands-on',idea:planned.pageTwoIdea}}:{})});
}
export type PathLesson={id:string;lesson_id:string;title:string;revision_number:number;age_min:number;age_max:number;subject:string;premium:boolean;state:'published'|'retired'|'draft'|'pending'|'rejected'|'withdrawn'};
export async function getAdminPath(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);let row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];if(!row)throw new ContentError('This path could not be found.',404);
  if((await client.query('SELECT removed_at FROM learning_path WHERE id=$1 FOR SHARE',[row.path_id])).rows[0]?.removed_at)throw new ContentError('This path was deleted.',404);
  row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];
  const data=await view(client,id);if(!data)throw new ContentError('This path includes unavailable content. Create a new draft and replace it.',409);
  const document:PathDocument={title:data.title,description:data.description,subjectId:data.subjectId,ageMin:data.ageMin,ageMax:data.ageMax,goal:data.goal,prerequisites:data.prerequisites,tags:data.tags,revisionIds:data.items.map(item=>item.revisionId),premium:row.premium as boolean};
  const events=(await client.query('SELECT action,reason,created_at FROM path_event WHERE path_id=$1 ORDER BY created_at DESC LIMIT 30',[row.path_id])).rows,planned=await plannedLessons(client,row.path_id);
  const aiPlanned=!!(await client.query("SELECT FROM generation_request g JOIN path_revision r ON r.id=g.path_revision_id WHERE r.path_id=$1 AND g.kind='path'",[row.path_id])).rowCount;
  const publishRequest=((await client.query('SELECT requested_at AS "requestedAt",problem FROM path_publish_request WHERE path_id=$1',[row.path_id])).rows[0]??null) as {requestedAt:string;problem:string}|null;
  const isAdmin=(await client.query('SELECT app_is_admin() AS yes')).rows[0].yes as boolean,byParent=row.kind==='parent';
  const parentName=byParent?((await client.query('SELECT admin_account_name($1) AS name',[row.owner_id])).rows[0]?.name as string|null)??'':'';
  const changes=(await client.query('SELECT id,fields,created_at,actor_id=app_actor() AS by_me FROM path_change WHERE path_id=$1 ORDER BY created_at DESC LIMIT 20',[row.path_id])).rows as {id:string;fields:string[];created_at:string;by_me:boolean}[];
  // The path's own lessons, published or not: the picker only lists published ones.
  const lessons=(await client.query(`SELECT r.id,r.lesson_id,r.title,r.revision_number,r.age_min,r.age_max,s.name AS subject,l.premium,
    CASE WHEN r.status='approved' AND r.visibility='public' THEN 'published' WHEN r.status='approved' THEN 'retired' ELSE r.status::text END AS state
    FROM path_item i JOIN lesson_revision r ON r.id=i.lesson_revision_id JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
    WHERE i.path_revision_id=$1 ORDER BY i.position`,[id])).rows as PathLesson[];
  // The cover and the latest request for a new one, so the editor can follow it.
  const coverRequest=(await client.query("SELECT id,status,outcome FROM generation_request WHERE kind='path_cover' AND input->>'pathRevisionId'=$1 ORDER BY created_at DESC LIMIT 1",[id])).rows[0]??null;
  return {aiPlanned,planned,publishRequest,document,lessons,cover:{assetId:(row.cover_asset_id??null) as string|null,request:coverRequest as {id:string;status:string;outcome:string}|null},revisionId:id,pathId:row.path_id as string,editVersion:row.edit_version as number,status:row.status as string,visibility:row.visibility as string,live:isAdmin&&(row.status==='approved'||byParent),byParent,parentName,shared:row.status==='approved'&&row.visibility==='public',changes,events};
});}
export async function savePath(pool:Pool,actor:string,id:string,input:unknown,version:number,plannedInput?:unknown){const planned=validatePlanned(plannedInput,Array.isArray((input as PathDocument|null)?.revisionIds)?(input as PathDocument).revisionIds.length:0),doc=validatePath(input,false,false,planned.length||plannedInput===undefined?0:1);if(!Number.isInteger(version)||version<0)throw new ContentError('Reload the path before saving.');return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);const identity=(await client.query('SELECT path_id FROM path_revision WHERE id=$1',[id])).rows[0];if(!identity)throw new ContentError('This path could not be found.',404);
  await client.query('SELECT id FROM learning_path WHERE id=$1 FOR UPDATE',[identity.path_id]);
  const row=(await client.query('SELECT * FROM path_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];
  // An approved path changes in place (migration 0045); a withdrawn one is reworked as a copy.
  // A parent's path is always changed in place, as the parent's own saves are (0047).
  const byParent=(await client.query("SELECT kind='parent' AS yes FROM learning_path WHERE id=$1",[row.path_id])).rows[0].yes as boolean,live=!!row.approved_at||byParent;
  if(row.status==='withdrawn'||(row.approved_at&&row.status!=='approved'))throw new ContentError('This path was withdrawn. Duplicate it as a new path to rework it.',409);
  if(!byParent&&!doc.goal)throw new ContentError('goal: use 1–1200 characters.');
  if(row.edit_version!==version)throw new ContentError('Someone saved a newer version. Your changes are still here; copy them before reloading.',409);
  const before=live?await documentOf(client,row):null;if(live)await liveEdit(client);
  // Free or premium is the admin's choice; parents' paths are always free. Leaving it out keeps it.
  const current=(await client.query('SELECT premium FROM learning_path WHERE id=$1',[row.path_id])).rows[0].premium as boolean;doc.premium??=current;
  if(doc.premium&&byParent)throw new ContentError(parentPathsFree);
  if(doc.premium!==current)await client.query('UPDATE learning_path SET premium=$2 WHERE id=$1',[row.path_id,doc.premium]);
  await client.query('UPDATE learning_path SET subject_id=$2 WHERE id=$1 AND subject_id<>$2',[row.path_id,doc.subjectId]);
  await client.query('UPDATE path_revision SET title=$2,description=$3,age_min=$4,age_max=$5,goal=$6,prerequisites=$7,tags=$8,edit_version=edit_version+1,updated_at=now() WHERE id=$1',[id,doc.title,doc.description,doc.ageMin,doc.ageMax,doc.goal,JSON.stringify(doc.prerequisites),JSON.stringify(doc.tags??[])]);await writeItems(client,id,doc,byParent?before!.revisionIds:[]);if(plannedInput!==undefined)await writePlanned(client,row.path_id,planned);else if(!doc.revisionIds.length&&!(await client.query('SELECT FROM path_planned_lesson WHERE path_id=$1',[row.path_id])).rowCount)throw new ContentError('Choose 1–30 different lessons.');
  if(before){await checkLivePath(client);const fields=changedPathParts(before,doc);if(fields.length)await client.query('INSERT INTO path_change(path_id,actor_id,fields) VALUES($1,$2,$3)',[row.path_id,actor,JSON.stringify(fields)]);}
  return {revisionId:id,editVersion:version+1,planned:await plannedLessons(client,row.path_id)};
});}
const pathLabels:[keyof PathDocument|'ages',string][]=[['title','title'],['description','summary'],['subjectId','subject'],['ages','ages'],['goal','learning goal'],['prerequisites','what to know first'],['tags','tags'],['revisionIds','lessons'],['premium','access']];
function changedPathParts(before:PathDocument,after:PathDocument){
  const same=(key:keyof PathDocument|'ages')=>key==='ages'?before.ageMin===after.ageMin&&before.ageMax===after.ageMax:JSON.stringify(before[key]??null)===JSON.stringify(after[key]??null);
  return pathLabels.filter(([key])=>!same(key)).map(([,label])=>label);
}
async function documentOf(client:PoolClient,row:{id:string;path_id:string;title:string;description:string;age_min:number;age_max:number;goal:string;prerequisites:string[];tags:string[]}):Promise<PathDocument>{
  const subject=(await client.query('SELECT subject_id FROM learning_path WHERE id=$1',[row.path_id])).rows[0].subject_id as string;
  const items=(await client.query('SELECT lesson_revision_id FROM path_item WHERE path_revision_id=$1 ORDER BY position',[row.id])).rows.map(item=>item.lesson_revision_id as string);
  const premium=(await client.query('SELECT premium FROM learning_path WHERE id=$1',[row.path_id])).rows[0].premium as boolean;
  return {title:row.title,description:row.description,subjectId:subject,ageMin:row.age_min,ageMax:row.age_max,goal:row.goal,prerequisites:row.prerequisites,tags:row.tags,revisionIds:items,premium};
}
// A live edit (migration 0045): the database lets an approved path change, then checks it once the edit is done.
export const liveEdit=(client:PoolClient)=>client.query("SELECT set_config('entrello.live_path_edit','on',true)");
const liveMessages:Record<string,string>={'entrello:path-lessons':'A published path needs 1–30 lessons.','entrello:path-published':'Every lesson in a published path must be published too. Replace or remove the ones that are not.',
  'entrello:path-ages':"Every lesson must cover the path's ages. Change the path ages or the lesson.",'entrello:path-goal':'A published path needs a learning goal and at least one tag.',
  'entrello:share-text':'Remove links, contact details or unkind words from the name and notes, or stop sharing first.'};
// Runs those checks now, so a problem comes back as a message the editor can show.
export async function checkLivePath(client:PoolClient){
  try{await client.query('SET CONSTRAINTS live_path_revision,live_path_item IMMEDIATE');}
  catch(error){const message=error instanceof Error?error.message:'',known=Object.keys(liveMessages).find(key=>message.includes(key));if(known)throw new ContentError(liveMessages[known],409);throw error;}
}
// A Entrello path's cover: an AI drawing or an admin's upload, or null to remove it. It changes in place, even on a
// published path, without touching edit_version, so an editor open on the path can still save.
export async function setPathCover(pool:Pool,actor:string,id:string,assetId:string|null){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  const row=(await client.query("SELECT r.path_id,r.status,r.approved_at,r.cover_asset_id,p.kind FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=$1 FOR UPDATE OF r",[id])).rows[0];
  if(!row)throw new ContentError('This path could not be found.',404);
  if(row.kind!=='curated')throw new ContentError('Only Entrello paths have a cover image.',409);
  if(row.status==='withdrawn')throw new ContentError('This path was withdrawn. Duplicate it as a new path to rework it.',409);
  if(assetId&&!(await client.query("SELECT FROM media_asset WHERE id=$1 AND state='ready'",[assetId])).rowCount)throw new ContentError('This image could not be found. Upload it again.',404);
  if(row.cover_asset_id===assetId)return;
  await liveEdit(client);
  await client.query('UPDATE path_revision SET cover_asset_id=$2,updated_at=now() WHERE id=$1',[id,assetId]);
  if(row.approved_at){await checkLivePath(client);await client.query('INSERT INTO path_change(path_id,actor_id,fields) VALUES($1,$2,$3)',[row.path_id,actor,JSON.stringify(['cover image'])]);}
});}
// The cover's stored image, for anyone who may read the path.
export async function pathCoverKey(pool:Pool,actor:string|null,id:string,variant:'preview'|'original'){return withContentActor(pool,actor,async client=>{
  const key=(await client.query('SELECT path_cover_key($1,$2) AS key',[id,variant])).rows[0]?.key as string|null;
  if(!key)throw new ContentError('This cover is not available.',404);return key;
});}
// "Duplicate as a new path": a private draft copy with the same lessons; the original is unchanged.
export async function duplicatePath(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);const row=(await client.query(`${base} WHERE r.id=$1`,[id])).rows[0];if(!row)throw new ContentError('Path not found.',404);
  const path=(await client.query('INSERT INTO learning_path(owner_id,subject_id,premium) VALUES($1,$2,$3) RETURNING id',[actor,row.subject_id,row.premium])).rows[0].id as string;
  const next=(await client.query('INSERT INTO path_revision(path_id,revision_number,title,description,age_min,age_max,goal,prerequisites,tags,cover_asset_id) VALUES($1,1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[path,row.title,row.description,row.age_min,row.age_max,row.goal,JSON.stringify(row.prerequisites),JSON.stringify(row.tags),row.cover_asset_id??null])).rows[0];
  // Copies remain editable even if a lesson has retired; it must be replaced before publishing.
  await client.query('INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) SELECT $1,lesson_id,lesson_revision_id,position FROM path_item WHERE path_revision_id=$2',[next.id,id]);return {pathId:path,revisionId:next.id as string,editVersion:0};
});}
// Publish needs no checklist: the editor's Publish button stands for it. Planned lessons whose lessons are published join the path in order.
export async function decidePath(pool:Pool,actor:string,id:string,body:{action?:unknown;reason?:unknown;checklist?:unknown}){return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);const row=(await client.query('SELECT * FROM path_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw new ContentError('This path could not be found.',404);
  const action=body.action,reason=typeof body.reason==='string'?body.reason.trim():'';if(reason.length>2000)throw new ContentError('Keep the reason under 2,000 characters.');
  if(!['publish','unpublish','withdraw'].includes(String(action)))throw new ContentError('Choose a path publication action.');
  if(action==='publish'){
    if(row.status==='approved'&&row.visibility==='public')throw new ContentError('This path is already published.',409);
    const planned=await plannedLessons(client,row.path_id),list=(items:PlannedLesson[])=>items.map(item=>`“${item.title}”`).join(', ');
    const missing=planned.filter(item=>!item.draftRevisionId&&!item.publishedRevisionId),unpublished=planned.filter(item=>!item.publishedRevisionId);
    if(missing.length)throw new ContentError(`Generate every lesson first, or remove the ones you don't need. Not generated yet: ${list(missing)}.`,409);
    if(unpublished.length)throw new ContentError(`Review and publish ${unpublished.length>1?'these lessons':'this lesson'} first: ${list(unpublished)}.`,409);
    if(planned.length&&row.status!=='draft')throw new ContentError('Planned lessons can only join a draft path.',409);
    const position=await joinPlanned(client,id,planned);
    if(!position)throw new ContentError('Add at least one lesson before publishing.');
    if(!row.goal.trim())throw new ContentError('Add a learning goal before publishing.');
    if(!row.tags.length)throw new ContentError('Add at least one tag so parents can find this path.');
    if((await client.query("SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=$1 AND (l.status<>'approved' OR l.visibility<>'public')",[id])).rowCount)throw new ContentError('One of these lessons is no longer published. Replace it before publishing.',409);
    if((await client.query('SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=$1 AND (l.age_min>$2 OR l.age_max<$3)',[id,row.age_min,row.age_max])).rowCount)throw new ContentError(`Every lesson must cover the path's ages, ${row.age_min}–${row.age_max}. Change the path ages or the lesson.`,409);
  }
  else if(row.status!=='approved')throw new ContentError('Only published paths can be unpublished.',409);
  const note=action==='publish'?{action,reason:reason||(row.status==='withdrawn'?'Published again by an admin.':''),checklist:{sequence:true,ageFit:true,goal:true}}:{action,reason:reason||'Unpublished by an admin.',checklist:{}};
  await client.query("SELECT set_config('entrello.path_decision',$1,true)",[JSON.stringify(note)]);
  await client.query('UPDATE path_revision SET status=$2,visibility=$3 WHERE id=$1',[id,action==='withdraw'?'withdrawn':'approved',action==='publish'?'public':row.visibility==='public'&&action==='unpublish'?'private':row.visibility]);
  if(action==='publish')await client.query('DELETE FROM path_publish_request WHERE path_id=$1',[row.path_id]);
});}
// Planned lessons whose lessons are published join the path after its lessons, in order; returns the lesson count.
async function joinPlanned(client:PoolClient,id:string,planned:PlannedLesson[]){
  let position=(await client.query('SELECT coalesce(max(position),0)::int AS n FROM path_item WHERE path_revision_id=$1',[id])).rows[0].n as number;
  for(const item of planned){
    const lesson=(await client.query('SELECT lesson_id FROM lesson_revision WHERE id=$1',[item.publishedRevisionId])).rows[0];
    if(!(await client.query('SELECT FROM path_item WHERE path_revision_id=$1 AND lesson_id=$2',[id,lesson.lesson_id])).rowCount)await client.query('INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,$4)',[id,lesson.lesson_id,item.publishedRevisionId,++position]);
    await client.query('DELETE FROM path_planned_lesson WHERE id=$1',[item.id]);
  }
  return position;
}
// New lessons joining a path that is already approved: a live edit, so families see them at once.
async function addPlannedLive(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);const row=(await client.query('SELECT * FROM path_revision WHERE id=$1 FOR UPDATE',[id])).rows[0];
  const planned=await plannedLessons(client,row.path_id);if(planned.some(item=>!item.publishedRevisionId))throw new ContentError('Publish every planned lesson first.',409);
  if(!planned.length)return;
  await liveEdit(client);await joinPlanned(client,id,planned);await client.query('UPDATE path_revision SET updated_at=now(),edit_version=edit_version+1 WHERE id=$1',[id]);await checkLivePath(client);
  await client.query('INSERT INTO path_change(path_id,actor_id,fields) VALUES($1,$2,$3)',[row.path_id,actor,JSON.stringify(['lessons'])]);
  await client.query('DELETE FROM path_publish_request WHERE path_id=$1',[row.path_id]);
});}
const listTitles=(items:PlannedLesson[])=>items.map(item=>`“${item.title}”`).join(', ');
// Publish from the editor. When every planned lesson's lesson is published, the path publishes now. Otherwise the generated
// drafts go to review together and the path waits; completeWaitingPath publishes it once the last lesson is approved.
// Every check that would stop the path later runs first, so nothing is submitted when one fails.
export async function publishPath(pool:Pool,actor:string,id:string){
  const {row,planned,drafts}=await withContentActor(pool,actor,async client=>{
    await assertAdmin(client);const row=(await client.query('SELECT * FROM path_revision WHERE id=$1',[id])).rows[0];if(!row)throw new ContentError('This path could not be found.',404);
    const planned=await plannedLessons(client,row.path_id),ids=planned.flatMap(item=>item.draftRevisionId?[item.draftRevisionId]:[]);
    const drafts=(await client.query(`SELECT r.id,r.title,r.description,r.status,r.edit_version,r.age_min,r.age_max,jsonb_array_length(r.tags) AS tags,
      (SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id) AS pages,(SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id AND p.asset_id IS NULL) AS unfinished FROM lesson_revision r WHERE r.id=ANY($1::uuid[])`,[ids])).rows;
    return {row,planned,drafts:new Map(drafts.map(draft=>[draft.id as string,draft]))};
  });
  const live=!!row.approved_at;
  if(live&&row.status!=='approved')throw new ContentError('This path was withdrawn. Duplicate it as a new path to rework it.',409);
  if(planned.every(item=>item.publishedRevisionId)){if(live)await addPlannedLive(pool,actor,id);else await decidePath(pool,actor,id,{action:'publish'});return {published:true};}
  const missing=planned.filter(item=>!item.approvedRevisionId&&!(item.requestStatus==='ready_for_review'&&item.draftRevisionId));
  if(missing.length)throw new ContentError(`Generate every lesson first, or remove the ones you don't need. Not generated yet: ${listTitles(missing)}.`,409);
  if(!row.goal.trim())throw new ContentError('Add a learning goal before publishing.');
  if(!row.tags.length)throw new ContentError('Add at least one tag so parents can find this path.');
  const waiting=planned.filter(item=>!item.approvedRevisionId),draftOf=(item:PlannedLesson)=>drafts.get(item.draftRevisionId!)!;
  const rejected=waiting.filter(item=>draftOf(item).status==='rejected');
  if(rejected.length)throw new ContentError(`A reviewer rejected ${listTitles(rejected)}. Generate ${rejected.length>1?'them':'it'} again, or remove ${rejected.length>1?'them':'it'}.`,409);
  const ages=waiting.filter(item=>draftOf(item).age_min>row.age_min||draftOf(item).age_max<row.age_max);
  if(ages.length)throw new ContentError(`Every lesson must cover the path's ages, ${row.age_min}–${row.age_max}. Change the path ages or these lessons: ${listTitles(ages)}.`,409);
  const incomplete=waiting.filter(item=>{const draft=draftOf(item);return draft.status==='draft'&&(!draft.title.trim()||!draft.description.trim()||!draft.tags||!draft.pages||draft.unfinished);});
  if(incomplete.length)throw new ContentError(`Give these lessons a title, summary, tags and every page image before review: ${listTitles(incomplete)}.`,409);
  for(const item of waiting){const draft=draftOf(item);if(draft.status==='draft')await submitForReview(pool,actor,draft.id,draft.edit_version);}
  await withContentActor(pool,actor,client=>client.query("INSERT INTO path_publish_request(path_id,requested_by) VALUES($1,$2) ON CONFLICT(path_id) DO UPDATE SET requested_by=$2,requested_at=now(),problem=''",[row.path_id,actor]));
  // Every lesson may already be approved, only not public yet.
  if(await completeWaitingPath(pool,actor,row.path_id))return {published:true};
  return {waiting:true,total:planned.length,approved:planned.length-waiting.length};
}
// Runs as the admin who asked. Approved lessons are made public, then the path is published as usual; a failure is kept to show in the editor.
export async function completeWaitingPath(pool:Pool,admin:string,pathId:string){
  const state=await withContentActor(pool,admin,async client=>{
    if(!(await client.query('SELECT FROM path_publish_request WHERE path_id=$1',[pathId])).rowCount)return null;
    const revision=(await client.query("SELECT id,status FROM path_revision WHERE path_id=$1 AND status IN ('draft','approved')",[pathId])).rows[0] as {id:string;status:string}|undefined;
    return {revision,planned:await plannedLessons(client,pathId)};
  });
  if(!state?.revision||state.planned.some(item=>!item.approvedRevisionId))return false;
  try{
    for(const item of state.planned)if(!item.publishedRevisionId)await setPublished(pool,admin,item.approvedRevisionId!,true,'Published with its learning path.');
    if(state.revision.status==='approved')await addPlannedLive(pool,admin,state.revision.id);
    else await decidePath(pool,admin,state.revision.id,{action:'publish',reason:'Published once all its lessons were approved.'});return true;
  }catch(error){
    await withContentActor(pool,admin,client=>client.query('UPDATE path_publish_request SET problem=$2 WHERE path_id=$1',[pathId,(error instanceof Error?error.message:'The path could not be published.').slice(0,2000)]));return false;
  }
}
// After a reviewer approves or publishes a lesson, any path waiting on its lessons publishes if they are all approved now.
export async function publishWaitingPaths(pool:Pool,actor:string){
  const waiting=await withContentActor(pool,actor,async client=>(await client.query('SELECT path_id,requested_by FROM path_publish_request')).rows);
  for(const item of waiting){try{await completeWaitingPath(pool,item.requested_by,item.path_id);}catch{/* The admin may have lost access; the path keeps waiting. */}}
}
export async function stopWaitingPath(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);await client.query('DELETE FROM path_publish_request WHERE path_id=(SELECT path_id FROM path_revision WHERE id=$1)',[id]);
});}
