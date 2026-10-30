import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,ingestImage} from '@/server/media/service';
import {withContentActor} from '@/server/db/content-context';
import {emptyLesson,type LessonDocument} from '@/features/authoring/document';
import {createLesson,copyRevision,getLesson,saveLesson} from '@/server/authoring/service';
import {catalogueSubjects,publishedLesson,searchCatalogue} from '@/server/catalogue/service';
import {noFilters} from '@/features/catalogue/filters';
import {approveForTest,withdrawForTest} from './editorial-helpers';
import {consumeLimit} from '@/server/auth/rate-limit';
import {renderLesson} from '@/server/render/service';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const admin=`catalogue-admin-${randomUUID()}`,subject=`cat-${randomUUID().slice(0,8)}`,other=`cat-${randomUUID().slice(0,8)}`;
const ids:Record<string,{lessonId:string;revisionId:string}>={};
const lessons:string[]=[];
let assetId:string;
const only=(changes:Partial<typeof noFilters>={})=>({...noFilters,subject,...changes});
const titles=async(changes:Partial<typeof noFilters>={})=>(await searchCatalogue(pool,only(changes))).lessons.map(l=>l.title).sort();

async function make(name:string,topic:string,doc:Partial<LessonDocument>,state:'public'|'private'|'draft'|'withdrawn'='public'){
  const base=emptyLesson(topic);
  const created=await createLesson(pool,admin,{...base,objectives:['Explore together'],parentGuidance:'Talk about it together.',pages:[{assetId,alt:'A complete lesson page'}],...doc});
  lessons.push(created.lessonId);ids[name]=created;
  if(state!=='draft') await withContentActor(pool,admin,async client=>{await approveForTest(client,created.revisionId,state==='private'?'private':'public');if(state==='withdrawn')await withdrawForTest(client,created.revisionId);});
}
beforeAll(async()=>{
  await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[admin,`${admin}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  for(const [id,name] of [[subject,'Catalogue maths'],[other,'Catalogue geography']]) await owner.query('INSERT INTO subject(id,name) VALUES($1,$2)',[id,name]);
  const shapes=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  const fractions=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'fractions','Fractions') RETURNING id",[subject])).rows[0].id;
  const climate=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'climate','Climate and weather') RETURNING id",[other])).rows[0].id;
  const image=await sharp({create:{width:620,height:877,channels:3,background:'#fff8e6'}}).png().toBuffer();
  assetId=(await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
  await make('circles',shapes,{title:'A little circle hunt',ageMin:3,ageMax:5,minutes:10,activityType:'hands-on',description:'Find round things at home.'});
  await make('fractions',fractions,{title:'Making sense of fractions',ageMin:10,ageMax:13,minutes:25,activityType:'explain-practise',difficulty:'challenging',objectives:['Explain equivalent fractions with paper strips']});
  await make('climates',climate,{title:'A world of climates',ageMin:9,ageMax:12,minutes:45,activityType:'puzzle',description:'Why deserts are dry and rainforests are wet.'});
  await make('draft',shapes,{title:'Unreviewed squares'},'draft');
  await make('private',shapes,{title:'Approved private triangles'},'private');
  await make('withdrawn',shapes,{title:'Withdrawn hexagons'},'withdrawn');
});
afterAll(async()=>{
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM auth_user WHERE id=$1',[admin]);
  await cleanupMedia(pool,store);
  await owner.query('DELETE FROM topic WHERE subject_id=ANY($1)',[[subject,other]]);await owner.query('DELETE FROM subject WHERE id=ANY($1)',[[subject,other]]);
  await pool.end();await owner.end();store.close();
});

describe('public catalogue',()=>{
  it('lists only the current published revision of each lesson',async()=>{
    expect(await titles()).toEqual(['A little circle hunt','Making sense of fractions']);
    const next=await copyRevision(pool,admin,ids.circles.revisionId),draft=await getLesson(pool,admin,next.revisionId);
    await saveLesson(pool,admin,next.revisionId,{...draft.document,title:'A bigger circle hunt'},draft.editVersion);
    expect(await titles()).toContain('A little circle hunt');
    await withContentActor(pool,admin,client=>approveForTest(client,next.revisionId));
    expect(await titles()).toEqual(['A bigger circle hunt','Making sense of fractions']);
    const card=(await searchCatalogue(pool,only({q:'circle'}))).lessons[0];
    expect(card).toMatchObject({revisionId:next.revisionId,pages:1,minutes:10,activityType:'hands-on',topicSlug:'shapes'});
  });
  it('filters by individual age, topic, time, type and difficulty',async()=>{
    expect(await titles({age:3})).toEqual(['A bigger circle hunt']);
    expect(await titles({age:13})).toEqual(['Making sense of fractions']);
    expect(await titles({age:7})).toEqual([]);
    expect(await titles({topic:'fractions'})).toEqual(['Making sense of fractions']);
    expect(await titles({time:'short'})).toEqual(['A bigger circle hunt']);
    expect(await titles({time:'medium',type:'explain-practise',difficulty:'challenging'})).toEqual(['Making sense of fractions']);
    expect(await titles({subject:other,time:'long',type:'puzzle'})).toEqual(['A world of climates']);
  });
  it('searches stemmed words, goals, subject names and partial titles, best match first',async()=>{
    expect(await titles({subject:null,q:'climate'})).toEqual(['A world of climates']);
    expect(await titles({subject:null,q:'deserts rainforest'})).toEqual(['A world of climates']);
    expect(await titles({q:'equivalent'})).toEqual(['Making sense of fractions']);
    expect(await titles({subject:null,q:'catalogue geography'})).toEqual(['A world of climates']);
    expect(await titles({q:'frac'})).toEqual(['Making sense of fractions']);
    expect(await titles({q:'100%_'})).toEqual([]);
    expect(await titles({q:'hexagons'})).toEqual([]);
  });
  it('offers working alternatives when nothing matches',async()=>{
    const empty=await searchCatalogue(pool,only({age:7,time:'short'}));
    expect(empty.total).toBe(0);
    expect(empty.suggestions.map(s=>[s.label,s.count])).toEqual([['All ages',1]]);
    expect(empty.suggestions[0].href).toContain('time=short');expect(empty.suggestions[0].href).not.toContain('age=');
    expect((await searchCatalogue(pool,only({age:4,type:'puzzle'}))).suggestions.map(s=>[s.label,s.count])).toEqual([['Any time, type or difficulty',1]]);
    const searched=await searchCatalogue(pool,only({q:'climates'}));
    expect(searched.suggestions.map(s=>s.label)).toEqual(['“climates” in every subject and age','Everything, without the search']);
  });
  it('never rate-limits catalogue renders of published lessons, only drafts',async()=>{
    const key=`anonymous-${randomUUID()}`;
    for(let i=0;i<61;i++) await consumeLimit(pool,`lesson-render:${key}`,60,3600);
    expect((await renderLesson(pool,store,null,ids.climates.revisionId,'preview-1',key)).mimeType).toBe('image/webp');
    await expect(renderLesson(pool,store,admin,ids.draft.revisionId,'preview-1',key)).rejects.toMatchObject({status:429});
  });
  it('shows subjects and topics with published counts and serves lesson pages for published lessons only',async()=>{
    const subjects=await catalogueSubjects(pool),maths=subjects.find(s=>s.id===subject)!;
    expect(maths.lessons).toBe(2);expect(maths.topics.map(t=>[t.slug,t.lessons])).toEqual([['fractions',1],['shapes',1]]);
    const page=await publishedLesson(pool,ids.fractions.lessonId);
    expect(page?.lesson.title).toBe('Making sense of fractions');expect(page?.pages).toHaveLength(1);expect(page?.lesson.first_published).toBeTruthy();
    for(const hidden of ['draft','private','withdrawn']) expect(await publishedLesson(pool,ids[hidden].lessonId)).toBeNull();
    await withContentActor(pool,admin,client=>withdrawForTest(client,ids.fractions.revisionId));
    expect(await titles()).toEqual(['A bigger circle hunt']);
    expect(await publishedLesson(pool,ids.fractions.lessonId)).toBeNull();
  });
});
