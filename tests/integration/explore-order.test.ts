import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,ingestImage} from '@/server/media/service';
import {withContentActor} from '@/server/db/content-context';
import {emptyLesson,type LessonDocument} from '@/features/authoring/document';
import {createLesson} from '@/server/authoring/service';
import {libraryTaste,searchCatalogue} from '@/server/catalogue/service';
import {saveReview} from '@/server/community/service';
import {noFilters} from '@/features/catalogue/filters';
import {approveForTest} from './editorial-helpers';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const admin=`explore-admin-${randomUUID()}`,parents=[1,2,3].map(i=>`explore-parent-${i}-${randomUUID()}`),subject=`exp-${randomUUID().slice(0,8)}`;
const ids:Record<string,{lessonId:string;revisionId:string}>={},lessons:string[]=[];
const browse=async(taste:Awaited<ReturnType<typeof libraryTaste>>|null=null)=>(await searchCatalogue(pool,{...noFilters,subject},taste)).lessons.map(l=>`${l.title}${l.tag?`:${l.tag}`:''}`);

// Each lesson is published `days` ago; the database keeps approval dates, so the test moves them back.
async function make(title:string,days:number,doc:Partial<LessonDocument>,assetId:string,topic:string){
  const created=await createLesson(pool,admin,{...emptyLesson(topic),title,objectives:['Explore together'],parentGuidance:'Talk about it together.',pages:[{assetId,alt:'A complete lesson page'}],...doc});
  lessons.push(created.lessonId);ids[title]=created;
  await withContentActor(pool,admin,client=>approveForTest(client,created.revisionId,'public'));
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=now()-make_interval(days=>$2) WHERE id=$1",[created.revisionId,days]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
}
beforeAll(async()=>{
  for(const id of [admin,...parents]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$2)',[subject,`Explore order ${subject}`]);
  const topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'order','Order') RETURNING id",[subject])).rows[0].id;
  const image=await sharp({create:{width:620,height:877,channels:3,background:'#fff8e6'}}).png().toBuffer();
  const assetId=(await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
  await make('Old',9,{},assetId,topic);
  await make('Fresh',1,{},assetId,topic);
  await make('Popular',10,{},assetId,topic);
  await make('Parents pick',5,{},assetId,topic);
  await make('Like your saves',11,{tags:['rivers']},assetId,topic);
  await make('Saved',20,{tags:['rivers']},assetId,topic);
  await make('Well rated',10,{},assetId,topic);
  // A parent's lesson: contributed is fixed at creation, so the test sets it directly.
  await owner.query('ALTER TABLE lesson DISABLE TRIGGER USER');
  try{await owner.query('UPDATE lesson SET contributed=true WHERE id=$1',[ids['Parents pick'].lessonId]);}finally{await owner.query('ALTER TABLE lesson ENABLE TRIGGER USER');}
  for(const parent of parents){
    await saveReview(pool,parent,{kind:'lesson',id:ids['Parents pick'].lessonId,revisionId:ids['Parents pick'].revisionId,rating:5,comment:''});
    await saveReview(pool,parent,{kind:'lesson',id:ids['Well rated'].lessonId,revisionId:ids['Well rated'].revisionId,rating:4,comment:''});
    await owner.query("SELECT record_lesson_stat($1,'download')",[ids.Popular.revisionId]);
  }
  await withContentActor(pool,parents[0],client=>client.query('INSERT INTO saved_lesson(user_id,lesson_id,revision_id,title) VALUES($1,$2,$3,$4)',[parents[0],ids.Saved.lessonId,ids.Saved.revisionId,'Saved']));
});
afterAll(async()=>{
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessons]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,...parents]]);
  await cleanupMedia(pool,store);
  await owner.query('DELETE FROM topic WHERE subject_id=$1',[subject]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);
  await pool.end();await owner.end();store.close();
});

describe('Explore order',()=>{
  it('shows new Rootnest lessons, then popular ones, then new parents’ favourites, then the rest by rating and date',async()=>{
    expect(await browse()).toEqual(['Fresh:new','Popular:hot','Parents pick','Well rated','Old','Like your saves','Saved']);
  });
  it('lifts lessons like the ones a parent saved, but not the saved ones themselves',async()=>{
    const taste=await libraryTaste(pool,parents[0]);
    expect(taste).toMatchObject({lessonIds:[ids.Saved.lessonId],tags:['rivers']});
    // The shared tag comes first; every other lesson here shares the saved one's subject, so the newest of them follow.
    expect(await browse(taste)).toEqual(['Fresh:new','Popular:hot','Parents pick','Like your saves','Old','Well rated','Saved']);
    expect(await libraryTaste(pool,parents[1])).toEqual({lessonIds:[],tags:[],subjectIds:[]});
  });
  it('keeps the best match first when searching',async()=>{
    expect((await searchCatalogue(pool,{...noFilters,subject,q:'old'})).lessons.map(l=>[l.title,l.tag])).toEqual([['Old',null]]);
  });
});
