import type {Pool,PoolClient,QueryResultRow} from 'pg';
import {withContentActor} from '../db/content-context';
import {catalogueHref,PAGE_SIZE,timeBands,type CatalogueFilters} from '@/features/catalogue/filters';
import {exploreOrder,stepTag,type CardTag} from '@/features/catalogue/explore-order';
import {favouriteRating} from '@/features/community/reviews';

export type CatalogueLesson={lessonId:string;revisionId:string;title:string;description:string;ageMin:number;ageMax:number;minutes:number;activityType:string;difficulty:string;subject:string;subjectIcon:string|null;contributed:boolean;premium:boolean;subjectId:string;topic:string;topicSlug:string;pages:number;origin:string;publishedAt:string;ratingAverage:number|null;ratings:number;tag?:CardTag|null;step?:number|null};

// The current published revision of each lesson. Callers run as the anonymous actor, so RLS
// alone limits rows to approved public revisions.
const CURRENT=`SELECT DISTINCT ON (r.lesson_id) r.* FROM lesson_revision r WHERE r.status='approved' AND r.visibility='public' ORDER BY r.lesson_id,r.revision_number DESC`;
const SEARCH=`websearch_to_tsquery('english'::regconfig,$QUERY)`;
const anonymous=<T>(pool:Pool,run:(client:PoolClient)=>Promise<T>)=>withContentActor(pool,null,run);

function where(filters:CatalogueFilters){
  const clauses:string[]=[],values:unknown[]=[];
  const add=(sql:string,...params:unknown[])=>{let text=sql;for(const param of params){values.push(param);text=text.replace('$?',`$${values.length}`);}clauses.push(text);};
  if(filters.age) add('c.age_min<=$? AND c.age_max>=$?',filters.age,filters.age);
  if(filters.subject) add('s.id=$?',filters.subject);
  if(filters.topic) add('t.slug=$?',filters.topic);
  if(filters.time) add('c.minutes BETWEEN $? AND $?',timeBands[filters.time].min,timeBands[filters.time].max);
  if(filters.type) add('c.activity_type=$?',filters.type);
  if(filters.difficulty) add('c.difficulty=$?',filters.difficulty);
  if(filters.tag) add('c.tags @> $?::jsonb',JSON.stringify([filters.tag]));
  if(filters.from) clauses.push(filters.from==='parents'?'l.contributed':'NOT l.contributed');
  let rank='NULL::real';
  if(filters.q){
    values.push(filters.q);const query=SEARCH.replace('$QUERY',`$${values.length}`);
    values.push(`%${filters.q.replace(/[\\%_]/g,match=>`\\${match}`)}%`);const like=`$${values.length}`;
    clauses.push(`(lesson_search_document(c.title,c.description,c.objectives,c.parent_guidance) @@ ${query} OR to_tsvector('english'::regconfig,s.name||' '||t.title) @@ ${query} OR c.title ILIKE ${like} OR to_tsvector('english'::regconfig,c.tags::text) @@ ${query} OR c.tags::text ILIKE ${like})`);
    rank=`ts_rank(lesson_search_document(c.title,c.description,c.objectives,c.parent_guidance),${query})+CASE WHEN c.title ILIKE ${like} THEN 0.5 ELSE 0 END+CASE WHEN c.tags::text ILIKE ${like} THEN 0.3 ELSE 0 END`;
  }
  return {sql:clauses.length?`WHERE ${clauses.join(' AND ')}`:'',values,rank};
}
const FROM=`FROM (${CURRENT}) c JOIN lesson l ON l.id=c.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id`;

const CARD=`c.lesson_id,c.id AS revision_id,c.title,c.description,c.age_min,c.age_max,c.minutes,c.activity_type,c.difficulty,c.approved_at,
      s.name AS subject,s.icon AS subject_icon,s.id AS subject_id,t.title AS topic,t.slug AS topic_slug,l.origin,l.contributed,l.premium,(SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=c.id) AS pages,
      rs.average AS rating_average,rs.total AS ratings`;
const cardFrom=(row:QueryResultRow):CatalogueLesson=>({subjectIcon:row.subject_icon??null,contributed:row.contributed===true,premium:row.premium===true,lessonId:row.lesson_id,revisionId:row.revision_id,title:row.title,description:row.description,ageMin:row.age_min,ageMax:row.age_max,minutes:row.minutes,activityType:row.activity_type,difficulty:row.difficulty,subject:row.subject,subjectId:row.subject_id,topic:row.topic,topicSlug:row.topic_slug,pages:row.pages,origin:row.origin,publishedAt:row.approved_at,ratingAverage:row.rating_average==null?null:Number(row.rating_average),ratings:row.ratings??0,tag:stepTag(row.step),step:row.step??null});

async function count(client:PoolClient,filters:CatalogueFilters){const w=where(filters);return (await client.query(`SELECT count(*)::int AS n ${FROM} ${w.sql}`,w.values)).rows[0].n as number;}

// What a parent's saved lessons say about them, for step 4 of the Explore order. Read as the parent,
// because saves are private; only these tags, subjects and ids reach the anonymous catalogue query.
export type LibraryTaste={lessonIds:string[];tags:string[];subjectIds:string[]};
export async function libraryTaste(pool:Pool,parentId:string):Promise<LibraryTaste>{return withContentActor(pool,parentId,async client=>{
  const rows=(await client.query(`SELECT b.lesson_id,r.tags,t.subject_id FROM saved_lesson b JOIN lesson_revision r ON r.id=b.revision_id JOIN lesson l ON l.id=b.lesson_id JOIN topic t ON t.id=l.primary_topic_id WHERE b.user_id=$1`,[parentId])).rows;
  return {lessonIds:rows.map(row=>row.lesson_id),tags:[...new Set(rows.flatMap(row=>row.tags as string[]))],subjectIds:[...new Set(rows.map(row=>row.subject_id as string))]};
});}

// Without search words, Explore follows the steps in features/catalogue/explore-order; a search keeps the best matches first.
function exploreSteps(w:{sql:string;values:unknown[]},taste:LibraryTaste|null,limit:number){
  const values=[...w.values],param=(value:unknown)=>{values.push(value);return `$${values.length}`;};
  const ids=param(taste?.lessonIds??[]),tags=param(taste?.tags??[]),subjects=param(taste?.subjectIds??[]);
  const {perStep,hotMin,newDays,communityDays}=exploreOrder;
  const step=(n:number,fits:string,order:string)=>`s${n} AS (SELECT lesson_id,${n} AS step,row_number() OVER(ORDER BY ${order},approved_at DESC,lesson_id) AS place FROM base WHERE ${fits}${n>1?` AND lesson_id NOT IN (${Array.from({length:n-1},(_,i)=>`SELECT lesson_id FROM s${i+1}`).join(' UNION ALL ')})`:''} ORDER BY place LIMIT ${perStep})`;
  const sql=`WITH base AS (SELECT ${CARD},NULL::real AS rank,count(*) OVER()::int AS total,coalesce(ra.activity,0) AS activity,
      (NOT l.contributed AND c.approved_at>=now()-interval '${newDays} days') AS is_new,
      (l.contributed AND c.approved_at>=now()-interval '${communityDays} days' AND rs.total>=${favouriteRating.ratings} AND rs.average>=${favouriteRating.average}) AS community_pick,
      CASE WHEN c.lesson_id=ANY(${ids}::uuid[]) THEN 0 ELSE (SELECT count(*)::int FROM jsonb_array_elements_text(c.tags) tag WHERE tag=ANY(${tags}::text[]))*3+(s.id=ANY(${subjects}::text[]))::int END AS similarity
      ${FROM} LEFT JOIN LATERAL rating_summary('lesson',c.lesson_id) rs ON true LEFT JOIN recent_lesson_activity(now()-interval '${exploreOrder.hotDays} days') ra ON ra.lesson_id=c.lesson_id ${w.sql}),
    ${step(1,'is_new','approved_at DESC')},${step(2,`activity>=${hotMin}`,'activity DESC')},${step(3,'community_pick','rating_average DESC')},${step(4,'similarity>0','similarity DESC')},
    picked AS (SELECT * FROM s1 UNION ALL SELECT * FROM s2 UNION ALL SELECT * FROM s3 UNION ALL SELECT * FROM s4)
    SELECT base.*,p.step FROM base LEFT JOIN picked p ON p.lesson_id=base.lesson_id
    ORDER BY coalesce(p.step,5),p.place,CASE WHEN base.ratings>=${favouriteRating.ratings} THEN base.rating_average END DESC NULLS LAST,base.approved_at DESC,base.lesson_id LIMIT ${limit}`;
  return {sql,values};
}

export async function searchCatalogue(pool:Pool,filters:CatalogueFilters,taste:LibraryTaste|null=null){
  return anonymous(pool,async client=>{
    const w=where(filters),limit=PAGE_SIZE*filters.page,explore=exploreSteps(w,taste,limit);
    const rows=(filters.q?await client.query(`SELECT ${CARD},${w.rank} AS rank,count(*) OVER()::int AS total ${FROM} LEFT JOIN LATERAL rating_summary('lesson',c.lesson_id) rs ON true ${w.sql}
      ORDER BY rank DESC NULLS LAST,c.approved_at DESC,c.lesson_id LIMIT ${limit}`,w.values):await client.query(explore.sql,explore.values)).rows;
    const lessons:CatalogueLesson[]=rows.map(cardFrom);
    const total=rows[0]?.total??(await count(client,filters));
    // Useful ways out of an empty result: relax one choice at a time and keep only those that help.
    const suggestions:{label:string;href:string;count:number}[]=[];
    if(total===0){
      const options:[string,Partial<CatalogueFilters>][]=[];
      if(filters.q) options.push([`“${filters.q}” in every subject and age`,{age:null,subject:null,topic:null,time:null,type:null,difficulty:null}],['Everything, without the search',{q:''}]);
      if(filters.age) options.push(['All ages',{age:null}]);
      if(filters.topic) options.push(['Every topic in this subject',{topic:null}]);
      if(filters.subject) options.push(['Every subject',{subject:null,topic:null}]);
      if(filters.time||filters.type||filters.difficulty) options.push(['Any time, type or difficulty',{time:null,type:null,difficulty:null}]);
      for(const [label,changes] of options){const relaxed={...filters,...changes,page:1};const n=await count(client,relaxed);if(n>0&&!suggestions.some(s=>s.href===catalogueHref(relaxed)))suggestions.push({label,href:catalogueHref(relaxed),count:n});}
    }
    return {lessons,total,hasMore:total>lessons.length,suggestions};
  });
}

// Every subject and topic with its number of published lessons, for the choice tiles.
export async function catalogueSubjects(pool:Pool){
  return anonymous(pool,async client=>{
    const rows=(await client.query(`SELECT s.id,s.name,s.icon,t.slug,t.title,count(c.id)::int AS lessons FROM subject s LEFT JOIN topic t ON t.subject_id=s.id
      LEFT JOIN lesson l ON l.primary_topic_id=t.id LEFT JOIN (${CURRENT}) c ON c.lesson_id=l.id GROUP BY s.id,s.name,s.icon,t.slug,t.title ORDER BY s.name,t.title`)).rows;
    type Subject={id:string;name:string;icon:string|null;lessons:number;topics:{slug:string;title:string;lessons:number}[]};
    const subjects=new Map<string,Subject>();
    for(const row of rows){
      const subject:Subject=subjects.get(row.id)??{id:row.id,name:row.name,icon:row.icon??null,lessons:0,topics:[]};subjects.set(row.id,subject);
      if(row.slug){subject.topics.push({slug:row.slug,title:row.title,lessons:row.lessons});subject.lessons+=row.lessons;}
    }
    return [...subjects.values()];
  });
}

export type LessonCounts={downloads:number;prints:number;saves:number};
async function countsFor(client:PoolClient,lessonId:string):Promise<LessonCounts>{const row=(await client.query('SELECT downloads,prints,saves FROM lesson_counts($1)',[lessonId])).rows[0];return {downloads:Number(row?.downloads??0),prints:Number(row?.prints??0),saves:Number(row?.saves??0)};}
export async function publishedLesson(pool:Pool,lessonId:string){
  return anonymous(pool,async client=>{
    const lesson=(await client.query(`SELECT c.*,l.origin,l.contributed,l.premium,(SELECT n.audio_created_at FROM lesson_narration n WHERE n.revision_id=c.id AND n.audio_key IS NOT NULL AND n.audio_script=n.script) AS read_aloud_at,cp.name AS creator_name,cp.slug AS creator_slug,s.name AS subject,s.icon AS subject_icon,s.id AS subject_id,t.title AS topic,t.slug AS topic_slug,
      (SELECT min(r.approved_at) FROM lesson_revision r WHERE r.lesson_id=c.lesson_id AND r.status='approved' AND r.visibility='public') AS first_published
      FROM (${CURRENT}) c JOIN lesson l ON l.id=c.lesson_id LEFT JOIN creator_profile cp ON cp.user_id=l.owner_id AND l.contributed AND cp.public AND cp.hidden_at IS NULL JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id WHERE c.lesson_id=$1`,[lessonId])).rows[0];
    if(!lesson) return null;
    const pages=(await client.query('SELECT page_number,alt_text,orientation FROM lesson_page WHERE revision_id=$1 ORDER BY page_number',[lesson.id])).rows as {page_number:number;alt_text:string;orientation:string}[];
    return {lesson,pages,counts:await countsFor(client,lessonId)};
  });
}
// Lesson cards for exact revisions, as the actor may read them.
export async function lessonCards(client:PoolClient,revisionIds:string[]){
  return (await client.query(`SELECT ${CARD} FROM lesson_revision c JOIN lesson l ON l.id=c.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id LEFT JOIN LATERAL rating_summary('lesson',c.lesson_id) rs ON true WHERE c.id=ANY($1::uuid[])`,[revisionIds])).rows.map(cardFrom);
}
// Cards for the current public revision of each lesson; lessons that are no longer public are left out.
export async function currentLessonCards(client:PoolClient,lessonIds:string[]){
  if(!lessonIds.length)return [];
  const rows=(await client.query(`SELECT c.id FROM (${CURRENT}) c WHERE c.lesson_id=ANY($1::uuid[])`,[lessonIds])).rows;
  return lessonCards(client,rows.map(row=>row.id as string));
}
// "You might also like": public lessons that share a tag or the subject. Shared tags count most, because
// they are the closest match; a lesson for the same ages beats one the child has outgrown. Ratings break ties.
export async function relatedLessons(pool:Pool,lesson:{lesson_id:string;tags:string[];subject_id:string;topic_slug:string;age_min:number;age_max:number},limit=3){
  return anonymous(pool,async client=>{
    const shared='(SELECT count(*)::int FROM jsonb_array_elements_text(c.tags) tag WHERE tag=ANY($2::text[]))';
    const score=`${shared}*3+(s.id=$3 AND t.slug=$4)::int*2+(s.id=$3)::int+(c.age_min<=$6 AND c.age_max>=$5)::int*2`;
    const rows=(await client.query(`SELECT ${CARD} ${FROM} LEFT JOIN LATERAL rating_summary('lesson',c.lesson_id) rs ON true WHERE c.lesson_id<>$1 AND (${shared}>0 OR s.id=$3)
      ORDER BY ${score} DESC,rs.average DESC NULLS LAST,c.approved_at DESC,c.lesson_id LIMIT $7`,[lesson.lesson_id,lesson.tags,lesson.subject_id,lesson.topic_slug,lesson.age_min,lesson.age_max,limit])).rows;
    return rows.map(cardFrom);
  });
}
// Exact-revision pages preserve curated-path/library pins. RLS permits approved
// public content or an existing saved grant; never serve drafts or withdrawal.
export async function readableLesson(pool:Pool,actor:string|null,revisionId:string){return withContentActor(pool,actor,async client=>{
  const lesson=(await client.query(`SELECT c.*,l.origin,l.contributed,l.premium,(SELECT n.audio_created_at FROM lesson_narration n WHERE n.revision_id=c.id AND n.audio_key IS NOT NULL AND n.audio_script=n.script) AS read_aloud_at,cp.name AS creator_name,cp.slug AS creator_slug,s.name AS subject,s.icon AS subject_icon,s.id AS subject_id,t.title AS topic,t.slug AS topic_slug,c.approved_at AS first_published FROM lesson_revision c JOIN lesson l ON l.id=c.lesson_id LEFT JOIN creator_profile cp ON cp.user_id=l.owner_id AND l.contributed AND cp.public AND cp.hidden_at IS NULL JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id WHERE c.id=$1 AND c.status='approved'`,[revisionId])).rows[0];if(!lesson)return null;
  const pages=(await client.query('SELECT page_number,alt_text,orientation FROM lesson_page WHERE revision_id=$1 ORDER BY page_number',[revisionId])).rows as {page_number:number;alt_text:string;orientation:string}[];return {lesson,pages,counts:await countsFor(client,lesson.lesson_id)};
});}
// Every public lesson and path, for sitemap.xml. Paths with a withdrawn dependency are left out.
export async function sitemapEntries(pool:Pool){return anonymous(pool,async client=>({
  lessons:(await client.query(`SELECT c.lesson_id AS id,c.title,c.approved_at AS updated FROM (${CURRENT}) c ORDER BY c.approved_at DESC LIMIT 5000`)).rows as {id:string;title:string;updated:Date}[],
  paths:(await client.query(`SELECT DISTINCT ON(r.path_id) r.path_id AS id,r.title,r.approved_at AS updated FROM path_revision r WHERE r.status='approved' AND r.visibility='public' AND path_is_curated(r.path_id) AND can_read_path_revision(r.id) ORDER BY r.path_id,r.revision_number DESC LIMIT 2000`)).rows as {id:string;title:string;updated:Date}[]
}));}
