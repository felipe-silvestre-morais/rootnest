import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,ingestImage} from '@/server/media/service';
import {withContentActor} from '@/server/db/content-context';
import {emptyLesson,type LessonDocument} from '@/features/authoring/document';
import {createLesson} from '@/server/authoring/service';
import {publishedLesson,relatedLessons} from '@/server/catalogue/service';
import {approveForTest} from './editorial-helpers';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const admin=`related-admin-${randomUUID()}`,id=randomUUID().slice(0,8),subject=`rel-${id}`,other=`rel-other-${id}`,first=`tag-a-${id}`,second=`tag-b-${id}`;
const lessons:string[]=[];
let assetId:string,main:string;
async function make(title:string,topic:string,doc:Partial<LessonDocument>,visibility:'public'|'private'='public'){
  const created=await createLesson(pool,admin,{...emptyLesson(topic),title,ageMin:5,ageMax:7,objectives:['Explore together'],parentGuidance:'Talk about it together.',pages:[{assetId,alt:'A complete lesson page'}],...doc});
  lessons.push(created.lessonId);await withContentActor(pool,admin,client=>approveForTest(client,created.revisionId,visibility));return created.lessonId;
}
beforeAll(async()=>{
  await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[admin,`${admin}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  for(const item of [subject,other])await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[item]);
  const topic=async(subjectId:string,slug:string)=>(await owner.query('INSERT INTO topic(subject_id,slug,title) VALUES($1,$2,$2) RETURNING id',[subjectId,slug])).rows[0].id as string;
  const shapes=await topic(subject,'shapes'),numbers=await topic(subject,'numbers'),maps=await topic(other,'maps');
  assetId=(await ingestImage(pool,store,admin,await sharp({create:{width:620,height:877,channels:3,background:'#fff8e6'}}).png().toBuffer(),{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
  main=await make('Main lesson',shapes,{tags:[first,second]});
  await make('Older in the subject',numbers,{ageMin:12,ageMax:13});
  await make('Same subject',numbers,{});
  await make('Same topic',shapes,{});
  await make('Shared tags',maps,{tags:[second,first]});
  await make('Nothing in common',maps,{});
  await make('Private match',shapes,{tags:[first,second]},'private');
});
afterAll(async()=>{
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM auth_user WHERE id=$1',[admin]);
  await cleanupMedia(pool,store);
  await owner.query('DELETE FROM topic WHERE subject_id=ANY($1)',[[subject,other]]);await owner.query('DELETE FROM subject WHERE id=ANY($1)',[[subject,other]]);
  await pool.end();await owner.end();store.close();
});
describe('related lessons',()=>{
  it('ranks shared tags, then topic, subject and age fit, leaving out unrelated and non-public lessons',async()=>{
    const {lesson}=(await publishedLesson(pool,main))!;
    const titles=async(limit?:number)=>(await relatedLessons(pool,lesson,limit)).map(item=>item.title);
    expect(await titles()).toEqual(['Shared tags','Same topic','Same subject']);
    expect(await titles(10)).toEqual(['Shared tags','Same topic','Same subject','Older in the subject']);
  });
});
