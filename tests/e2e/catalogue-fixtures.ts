import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import sharp from 'sharp';
import {createPool} from '../../src/server/db/connection';
import {createObjectStore} from '../../src/server/media/store';
import {cleanupMedia,ingestImage} from '../../src/server/media/service';
import {copyRevision,createLesson,getLesson,saveLesson} from '../../src/server/authoring/service';
import {withContentActor} from '../../src/server/db/content-context';
import {emptyLesson,type LessonDocument} from '../../src/features/authoring/document';
import {approveForTest} from '../integration/editorial-helpers';
import {setPublished} from '../../src/server/editorial/service';

export type FixtureLesson={title:string;subject:'maths'|'geography'|'science';ageMin:number;ageMax:number}&Partial<LessonDocument>;
// Publishes lessons through the enforced editorial path in the local development services, then removes them completely.
export async function publishCatalogueFixtures(lessons:FixtureLesson[]){
  const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};
  if(env.APP_ENV!=='development'||!['localhost','127.0.0.1'].includes(new URL(env.MIGRATION_DATABASE_URL??'').hostname)) throw new Error('Catalogue fixtures require local development services.');
  const owner=createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL}),pool=createPool(env),store=createObjectStore(env);
  const admin=`catalogue-fixture-${randomUUID()}`,published:{lessonId:string;revisionId:string;title:string}[]=[];
  await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[admin,`${admin}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  const art=await sharp({create:{width:1240,height:1754,channels:3,background:'#fff8e6'}}).composite([{input:await sharp({create:{width:700,height:700,channels:3,background:'#4057d6'}}).png().toBuffer(),gravity:'centre'}]).png().toBuffer();
  const asset=(await ingestImage(pool,store,admin,art,{contentType:'image/png',name:'fixture.png',origin:'human',rights:'Created for browser tests',licence:'Original work'})).id;
  for(const lesson of lessons){
    const name=lesson.subject[0].toUpperCase()+lesson.subject.slice(1);
    await owner.query('INSERT INTO subject(id,name,icon) VALUES($1,$2,$1) ON CONFLICT DO NOTHING',[lesson.subject,name]);
    const topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'first-discoveries','First discoveries') ON CONFLICT(subject_id,slug) DO UPDATE SET title=topic.title RETURNING id",[lesson.subject])).rows[0].id;
    const {subject:_subject,...fields}=lesson;void _subject;
    const doc:LessonDocument={...emptyLesson(topic),objectives:['Explore the idea together'],parentGuidance:'Read the page together and talk about what you notice.',answers:['Answers will vary.'],pages:[{assetId:asset,alt:'A lesson page with a large blue square'}],...fields,topicId:topic};
    const created=await createLesson(pool,admin,doc);
    await withContentActor(pool,admin,client=>approveForTest(client,created.revisionId));
    published.push({...created,title:lesson.title});
  }
  return {lessons:published,
    // Spec 19: a newer approved, published version of a fixture lesson.
    async publishNewVersion(revisionId:string,changes:Partial<LessonDocument>){if(!published.some(item=>item.revisionId===revisionId))throw new Error('Only fixture lessons may change.');const copy=await copyRevision(pool,admin,revisionId),lesson=await getLesson(pool,admin,copy.revisionId);await saveLesson(pool,admin,copy.revisionId,{...lesson.document,...changes},lesson.editVersion);await withContentActor(pool,admin,client=>approveForTest(client,copy.revisionId));return copy.revisionId;},
    async retire(revisionId:string){if(!published.some(item=>item.revisionId===revisionId))throw new Error('Only fixture lessons may be retired.');await setPublished(pool,admin,revisionId,false,'Retired for a library browser check.');},async cleanup(){
    try{
      await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
      try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=$1)",[admin]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
      await owner.query('DELETE FROM auth_user WHERE id=$1',[admin]);await cleanupMedia(pool,store);
    }finally{await owner.end();await pool.end();store.close();}
  }};
}
