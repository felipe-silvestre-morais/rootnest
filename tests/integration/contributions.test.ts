import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {approveForTest} from './editorial-helpers';
import {getLesson,saveLesson} from '@/server/authoring/service';
import {decide,submitForReview} from '@/server/editorial/service';
import {createContribution,deleteContribution,myLessons,submitContribution} from '@/server/contributions/service';
import {creatorPage,hideCreator,myCreator,saveCreator} from '@/server/creators/service';
import {publishedLesson,searchCatalogue} from '@/server/catalogue/service';
import {noFilters} from '@/features/catalogue/filters';
import {recordLessonStat} from '@/server/beta/funnel';
import {saveResource} from '@/server/library/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const tag=randomUUID().slice(0,8),admin=`contrib-admin-${randomUUID()}`,alice=`contrib-a-${randomUUID()}`,bob=`contrib-b-${randomUUID()}`,moderator=`contrib-m-${randomUUID()}`,subject=`contrib-${tag}`;
const users=[admin,alice,bob,moderator],assets:string[]=[];let topic:string,lesson:{lessonId:string;revisionId:string},draft:{lessonId:string;revisionId:string};
const rows=async(actor:string|null,sql:string,values:unknown[]=[])=>withContentActor(pool,actor,async client=>(await client.query(sql,values)).rows);
async function image(user:string){const id=randomUUID();assets.push(id);
  await owner.query(`INSERT INTO media_asset(id,owner_id,role,state,original_key,preview_key,filename,byte_size,width,height,sha256,origin,rights,licence) VALUES($1,$2,'printable_image','ready',$3,$4,'page.webp',100,1240,1754,repeat('a',64),'human','Drawn by me','Original work')`,[id,user,`media/${id}/original.webp`,`media/${id}/preview.webp`]);return id;}
const doc=(asset:string,title=`Leaf rubbing ${tag}`)=>({title,description:'Make rubbings of leaves',topicId:topic,ageMin:4,ageMax:8,difficulty:'introductory',minutes:20,activityType:'hands-on',objectives:['Notice leaf shapes'],tags:['Leaf Art',`tag-${tag}`],prerequisites:[],parentGuidance:'Collect a few leaves first.',answers:[],pages:[{assetId:asset,alt:'A page with leaf outlines to colour'}]});
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'leaves','Leaves') RETURNING id",[subject])).rows[0].id;
});
afterAll(async()=>{
  const lessons=(await owner.query('SELECT l.id FROM lesson l JOIN topic t ON t.id=l.primary_topic_id WHERE t.subject_id=$1',[subject])).rows.map(row=>row.id);
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessons]);await owner.query('DELETE FROM media_asset WHERE id=ANY($1)',[assets]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});

describe('parent lessons (Spec 20)',()=>{
  it('creates a private contributed lesson that only admins can see before submission',async()=>{
    const asset=await image(alice);lesson=await createContribution(pool,alice,doc(asset));
    expect(await rows(alice,'SELECT contributed,origin FROM lesson WHERE id=$1',[lesson.lessonId])).toEqual([{contributed:true,origin:'human'}]);
    // Admins see everything parents make (migration 0047); moderators wait until it is submitted.
    expect(await rows(admin,'SELECT id FROM lesson_revision WHERE id=$1',[lesson.revisionId])).toHaveLength(1);expect(await rows(admin,'SELECT id FROM media_asset WHERE id=$1',[asset])).toHaveLength(1);
    for(const actor of [moderator,bob]){expect(await rows(actor,'SELECT id FROM lesson_revision WHERE id=$1',[lesson.revisionId])).toEqual([]);expect(await rows(actor,'SELECT id FROM media_asset WHERE id=$1',[asset])).toEqual([]);}
    await expect(getLesson(pool,bob,lesson.revisionId)).rejects.toMatchObject({status:404});
    await expect(createContribution(pool,bob,doc(asset,'Borrowed image'))).rejects.toBeDefined();
    await expect(rows(alice,"INSERT INTO lesson(owner_id,primary_topic_id,origin) VALUES($1,$2,'platform')",[alice,topic])).rejects.toBeDefined();
    expect((await myLessons(pool,alice))[0]).toMatchObject({status:'draft',published:false});
  });
  it('needs the contribution agreement to submit, then shows the editor’s reasons',async()=>{
    await expect(submitForReview(pool,alice,lesson.revisionId,0)).rejects.toBeDefined();
    await expect(submitContribution(pool,alice,lesson.revisionId,{editVersion:0,ownWork:true})).rejects.toMatchObject({status:400});
    await expect(submitContribution(pool,bob,lesson.revisionId,{editVersion:0,ownWork:true,rightsTransfer:true})).rejects.toMatchObject({status:404});
    await submitContribution(pool,alice,lesson.revisionId,{editVersion:0,ownWork:true,rightsTransfer:true});
    expect(await rows(moderator,'SELECT terms_version,own_work,rights_transfer FROM contribution_agreement WHERE revision_id=$1',[lesson.revisionId])).toEqual([{terms_version:'entrello-contribution-2026-11',own_work:true,rights_transfer:true}]);
    expect(await rows(moderator,'SELECT id FROM lesson_revision WHERE id=$1',[lesson.revisionId])).toHaveLength(1);
    expect((await myLessons(pool,alice))[0].status).toBe('waiting');
    await decide(pool,moderator,lesson.revisionId,{decision:'changes',reason:'Please describe page 1 in more detail.',editVersion:0});
    expect((await myLessons(pool,alice))[0]).toMatchObject({status:'changes',reason:'Please describe page 1 in more detail.'});
  });
  it('publishes after review; the lesson then stays with Entrello',async()=>{
    const snapshot=await getLesson(pool,alice,lesson.revisionId);
    await saveLesson(pool,alice,lesson.revisionId,{...snapshot.document,pages:[{...snapshot.document.pages[0],alt:'A page of five leaf outlines, an oak, a maple and three more, to rub with crayons'}]},snapshot.editVersion);
    await submitContribution(pool,alice,lesson.revisionId,{editVersion:snapshot.editVersion+1,ownWork:true,rightsTransfer:true});
    await withContentActor(pool,moderator,client=>approveForTest(client,lesson.revisionId));
    expect((await myLessons(pool,alice))[0].status).toBe('published');
    const page=await publishedLesson(pool,lesson.lessonId);expect(page?.lesson).toMatchObject({contributed:true,creator_name:null});
    await expect(deleteContribution(pool,alice,lesson.revisionId)).rejects.toMatchObject({status:409});
    const find=async(from:'parents'|'entrello')=>(await searchCatalogue(pool,{...noFilters,q:tag,from})).lessons.map(item=>({id:item.lessonId,contributed:item.contributed}));
    expect(await find('parents')).toEqual([{id:lesson.lessonId,contributed:true}]);expect(await find('entrello')).toEqual([]);
    // Tags are tidied, filter Explore and match the search box.
    expect(page?.lesson.tags).toEqual(['leaf art',`tag-${tag}`]);
    expect((await searchCatalogue(pool,{...noFilters,tag:`tag-${tag}`})).lessons.map(item=>item.lessonId)).toEqual([lesson.lessonId]);
    expect((await searchCatalogue(pool,{...noFilters,tag:'no-such-tag'})).lessons).toEqual([]);
    // Counts are anonymous totals; browsers that ask not to be tracked are skipped.
    await recordLessonStat(pool,lesson.revisionId,'print',new Headers());await recordLessonStat(pool,lesson.revisionId,'download',new Headers());await recordLessonStat(pool,lesson.revisionId,'download',new Headers({dnt:'1'}));await saveResource(pool,bob,'lesson',lesson.revisionId);
    expect((await publishedLesson(pool,lesson.lessonId))?.counts).toEqual({prints:1,downloads:1,saves:1});
    draft=await createContribution(pool,alice,doc(await image(alice),`Unsent draft ${tag}`));
  });
});

describe('creator names (Spec 20)',()=>{
  it('credits a public, screened, unique creator name with a creator page',async()=>{
    for(const name of ['Entrello Team','Visit www.example.com','x'])await expect(saveCreator(pool,alice,{name,public:true})).rejects.toBeDefined();
    await saveCreator(pool,alice,{name:`Leafy ${tag}`,public:false});expect(await creatorPage(pool,`leafy-${tag}`)).toBeNull();
    await saveCreator(pool,alice,{name:`Leafy ${tag}`,public:true});
    const page=await creatorPage(pool,`leafy-${tag}`);expect(page?.lessons.map(item=>item.lessonId)).toEqual([lesson.lessonId]);
    expect((await publishedLesson(pool,lesson.lessonId))?.lesson).toMatchObject({creator_name:`Leafy ${tag}`,creator_slug:`leafy-${tag}`});
    await expect(saveCreator(pool,bob,{name:`LEAFY ${tag}`,public:true})).rejects.toMatchObject({status:409});
    expect(await rows(null,'SELECT name FROM creator_profile WHERE user_id=$1',[bob])).toEqual([]);
  });
  it('lets moderators hide a name with a reason the parent sees, and a new name start fresh',async()=>{
    await expect(hideCreator(pool,bob,`leafy-${tag}`,'Not appropriate')).rejects.toBeDefined();
    await expect(rows(alice,"UPDATE creator_profile SET hidden_at=now() WHERE user_id=$1",[alice])).rejects.toBeDefined();
    await hideCreator(pool,moderator,`leafy-${tag}`,'This name looks like a business.');
    expect(await creatorPage(pool,`leafy-${tag}`)).toBeNull();expect((await myCreator(pool,alice))?.hidden).toBe('This name looks like a business.');
    expect((await publishedLesson(pool,lesson.lessonId))?.lesson.creator_name).toBeNull();
    await expect(saveCreator(pool,alice,{name:`Leafy ${tag}`,public:true})).rejects.toMatchObject({status:409});
    await saveCreator(pool,alice,{name:`Leaf friend ${tag}`,public:true});expect((await myCreator(pool,alice))?.hidden).toBeNull();
    expect((await creatorPage(pool,`leaf-friend-${tag}`))?.name).toBe(`Leaf friend ${tag}`);
  });
  it('keeps published lessons after account deletion, without the link to the parent',async()=>{
    await owner.query('DELETE FROM auth_user WHERE id=$1',[alice]);
    expect((await owner.query('SELECT owner_id,contributed FROM lesson WHERE id=$1',[lesson.lessonId])).rows[0]).toEqual({owner_id:null,contributed:true});
    expect((await owner.query('SELECT user_id FROM contribution_agreement WHERE revision_id=$1',[lesson.revisionId])).rows[0].user_id).toBeNull();
    expect((await owner.query('SELECT count(*)::int AS n FROM lesson WHERE id=$1',[draft.lessonId])).rows[0].n).toBe(0);
    expect((await owner.query('SELECT count(*)::int AS n FROM creator_profile WHERE user_id=$1',[alice])).rows[0].n).toBe(0);
    expect((await publishedLesson(pool,lesson.lessonId))?.lesson).toMatchObject({contributed:true,creator_name:null});
  });
});
