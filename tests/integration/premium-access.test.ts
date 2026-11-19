import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {createObjectStore} from '@/server/media/store';
import {ingestImage,cleanupMedia} from '@/server/media/service';
import {lessonOriginal,previewCache,renderLesson,renderLessonFile} from '@/server/render/service';
import {readAloudAudio} from '@/server/voice/service';
import {addToPlan} from '@/server/plans/service';
import {createParentPath,lessonOptions,myPath,saveParentPath} from '@/server/paths/parent';
import {saveResource} from '@/server/library/service';
import {createPath,decidePath} from '@/server/paths/service';
import {subscribe} from '@/server/subscriptions/service';
import {approveForTest} from './editorial-helpers';
import {emptyLesson} from '@/features/authoring/document';
import {createLesson,duplicateLesson,getLesson,saveLesson} from '@/server/authoring/service';
import {getAdminPath,publicPath,savePath} from '@/server/paths/service';
import {currentLessonCards,publishedLesson,readableLesson} from '@/server/catalogue/service';
import {lessonForViewer,pathForViewer} from '@/server/access/viewer';
import {landingShowcase} from '@/server/catalogue/showcase';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'entrello-test'}),run=randomUUID();
const admin=`pa-admin-${run}`,alice=`pa-free-${run}`,bob=`pa-premium-${run}`,subject=`pa-${run.slice(0,8)}`;
let topic:string;const lessonIds:string[]=[],pathIds:string[]=[];
type Made={lessonId:string;revisionId:string};let premium:Made,free:Made,later:Made;let freePath:{pathId:string;revisionId:string},premiumPath:{pathId:string;revisionId:string};
const key=(actor:string)=>`actor:${actor}:${run}`;
async function lesson(title:string,isPremium:boolean):Promise<Made>{
  const lessonId=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,premium) VALUES($1,$2,$3) RETURNING id',[admin,topic,isPremium])).rows[0].id;lessonIds.push(lessonId);
  const revisionId=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance,answers,tags) VALUES($1,1,$2,3,13,$3,'Explore together',$4,'[\"shapes\"]') RETURNING id",[lessonId,title,JSON.stringify(['Notice shapes']),JSON.stringify(['What shape is a wheel? A circle'])])).rows[0].id;
  for(const page of [1,2]){
    const image=await sharp({create:{width:620,height:877,channels:3,background:page===1?'#fff8e6':'#e6f0ff'}}).png().toBuffer();
    const asset=(await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
    const client=await owner.connect();
    try{await client.query('BEGIN');await client.query("SELECT set_config('entrello.user_id',$1,true)",[admin]);
      await client.query('INSERT INTO revision_asset(revision_id,asset_id) VALUES($1,$2)',[revisionId,asset]);
      await client.query("INSERT INTO lesson_page(revision_id,page_number,asset_id,alt_text,content) VALUES($1,$2,$3,'A complete test page','{}')",[revisionId,page,asset]);
      await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
  await withContentActor(pool,admin,client=>approveForTest(client,revisionId));
  await owner.query("INSERT INTO lesson_narration(revision_id,script,audio_key,audio_type,audio_script) VALUES($1,'Hello',$2,'audio/wav','Hello')",[revisionId,`audio/${randomUUID()}/${'a'.repeat(16)}.wav`]);
  return {lessonId,revisionId};
}
const pathDoc=(revisionIds:string[],title:string)=>({title,description:'A small adventure',subjectId:subject,ageMin:3,ageMax:13,goal:'Recognise shapes',prerequisites:[],tags:['shapes'],revisionIds});
async function publishedPath(revisionIds:string[],title:string){const made=await createPath(pool,admin,pathDoc(revisionIds,title));pathIds.push(made.pathId);await decidePath(pool,admin,made.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});return made;}
beforeAll(async()=>{
  for(const id of [admin,alice,bob])await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  premium=await lesson('Premium shapes',true);free=await lesson('Free shapes',false);later=await lesson('Later shapes',false);
  freePath=await publishedPath([free.revisionId,premium.revisionId],'Free path');
  premiumPath=await publishedPath([free.revisionId],'Premium path');await owner.query('UPDATE learning_path SET premium=true WHERE id=$1',[premiumPath.pathId]);
  await subscribe(pool,bob,'month');
},60000);
afterAll(async()=>{
  await owner.query("DELETE FROM learning_path WHERE owner_id=ANY($1) AND kind='parent'",[[alice,bob]]);await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[alice,bob]]);
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=ANY($1)",[pathIds]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query('DELETE FROM learning_path WHERE id=ANY($1)',[pathIds]);await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,alice,bob]]);await cleanupMedia(pool,store);
  await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();store.close();
});
describe('premium access on the server',()=>{
  it('free parent cannot download, print or view page 2 of a premium lesson',async()=>{
    for(const kind of ['pdf','guide','page-1','page-2'] as const)await expect(renderLesson(pool,store,alice,premium.revisionId,kind,key(alice))).rejects.toMatchObject({status:403});
    await expect(renderLessonFile(pool,store,null,premium.revisionId,'preview-2',key('anon'),null)).rejects.toMatchObject({status:403});
    await expect(renderLesson(pool,store,alice,premium.revisionId,'page-2',key(alice))).rejects.toMatchObject({status:403});
  });
  it('free parent can see page 1 preview and card of a premium lesson',async()=>{
    for(const kind of ['preview-1','card-1'] as const)expect((await renderLessonFile(pool,store,alice,premium.revisionId,kind,key(alice),null)).bytes?.length).toBeGreaterThan(0);
  });
  it('the full-size page 1 image stays locked, even for the on-screen viewer',async()=>{
    for(const actor of [null,alice])await expect(renderLesson(pool,store,actor,premium.revisionId,'page-1',key(actor??'anon'))).rejects.toMatchObject({status:403});
    expect((await renderLesson(pool,store,bob,premium.revisionId,'page-1',key(bob))).bytes.length).toBeGreaterThan(0);
  });
  it('premium parent can download a premium lesson',async()=>{
    expect((await renderLesson(pool,store,bob,premium.revisionId,'pdf',key(bob))).mimeType).toBe('application/pdf');
    expect((await renderLessonFile(pool,store,bob,premium.revisionId,'preview-2',key(bob),null)).bytes?.length).toBeGreaterThan(0);
  });
  it('free lessons stay open to everyone',async()=>{
    expect((await renderLesson(pool,store,null,free.revisionId,'guide',key('anon'))).mimeType).toBe('application/pdf');
  });
  it('locks a lesson by its identity, whichever revision is asked for',async()=>{
    // One version per lesson (migration 0043): the flag on lesson decides for every revision id that points at it.
    const open=async(actor:string|null,revision:string)=>withContentActor(pool,actor,async client=>(await client.query('SELECT lesson_open($1) AS open',[revision])).rows[0].open as boolean);
    expect(await open(alice,later.revisionId)).toBe(true);
    await owner.query('UPDATE lesson SET premium=true WHERE id=$1',[later.lessonId]);
    expect(await open(alice,later.revisionId)).toBe(false);expect(await open(null,later.revisionId)).toBe(false);expect(await open(bob,later.revisionId)).toBe(true);
    await owner.query('UPDATE lesson SET premium=false WHERE id=$1',[later.lessonId]);
  });
  it('free viewers get a protected page 1 of a premium lesson; Premium viewers get the clear one',async()=>{
    const width=async(actor:string|null,revision:string)=>{const render=await renderLessonFile(pool,store,actor,revision,'preview-1',key(actor??'anon'),null);
      return {fingerprint:render.fingerprint,width:(await sharp(render.bytes!).metadata()).width};};
    const [anon,free_,paid,freeLesson]=await Promise.all([width(null,premium.revisionId),width(alice,premium.revisionId),width(bob,premium.revisionId),width(alice,free.revisionId)]);
    // The protected copy is a different, smaller file (72 DPI against 96), so it never serves a Premium viewer or the other way round.
    expect(anon.fingerprint).toBe(free_.fingerprint);expect(free_.fingerprint).not.toBe(paid.fingerprint);
    expect(free_.width).toBeLessThan(paid.width!);expect(freeLesson.width).toBe(paid.width);
    // Asking again serves the stored protected copy, not the Premium one stored for the same page.
    expect((await width(alice,premium.revisionId)).fingerprint).toBe(free_.fingerprint);
    const kinds=(await owner.query("SELECT kind FROM lesson_render WHERE revision_id=$1 AND kind IN ('preview-1','locked-1') ORDER BY kind",[premium.revisionId])).rows.map(row=>row.kind);
    expect(kinds).toEqual(['locked-1','preview-1']);
  });
  it('admins download a page exactly as stored, with no footer; nobody else can',async()=>{
    const key_=(await owner.query('SELECT m.original_key FROM lesson_page p JOIN media_asset m ON m.id=p.asset_id WHERE p.revision_id=$1 AND p.page_number=1',[premium.revisionId])).rows[0].original_key;
    const file=await lessonOriginal(pool,store,admin,premium.revisionId,1);
    expect(Buffer.compare(file.bytes,await store.get(key_))).toBe(0);expect(file.mimeType).toBe('image/webp');expect(file.filename).toMatch(/-page-1-original\.webp$/);
    for(const actor of [bob,alice,null])await expect(lessonOriginal(pool,store,actor,premium.revisionId,1)).rejects.toMatchObject({status:403});
    await expect(lessonOriginal(pool,store,admin,premium.revisionId,3)).rejects.toMatchObject({status:404});
  });
  it('premium previews are not publicly cacheable',async()=>{
    const render=await renderLessonFile(pool,store,null,premium.revisionId,'preview-1',key('anon'),null);
    expect(render.premium).toBe(true);expect(previewCache(render)['Cache-Control']).toBe('private, no-store');
    const open=await renderLessonFile(pool,store,null,free.revisionId,'preview-1',key('anon'),null);
    expect(open.premium).toBe(false);expect(previewCache(open)['Cache-Control']).toBe('private, max-age=300');
  });
  it('audio is premium-only even on a free lesson',async()=>{
    await expect(readAloudAudio(pool,alice,free.revisionId)).rejects.toMatchObject({status:403});
    await expect(readAloudAudio(pool,null,free.revisionId)).rejects.toMatchObject({status:403});
    expect((await readAloudAudio(pool,bob,free.revisionId)).type).toBe('audio/wav');
    expect((await readAloudAudio(pool,admin,premium.revisionId)).type).toBe('audio/wav');
  });
  it('free parent cannot add a premium lesson or path to the plan',async()=>{
    await expect(addToPlan(pool,alice,{kind:'lesson',revisionId:premium.revisionId})).rejects.toMatchObject({status:403});
    await expect(addToPlan(pool,alice,{kind:'path',revisionId:premiumPath.revisionId})).rejects.toMatchObject({status:403});
    await addToPlan(pool,alice,{kind:'path',revisionId:freePath.revisionId});
    await addToPlan(pool,alice,{kind:'lesson',revisionId:free.revisionId});
    await addToPlan(pool,bob,{kind:'lesson',revisionId:premium.revisionId});
  });
  it('free parent cannot save a premium path, can save a premium lesson',async()=>{
    await expect(saveResource(pool,alice,'path',premiumPath.revisionId)).rejects.toMatchObject({status:403});
    await saveResource(pool,alice,'lesson',premium.revisionId);
    await saveResource(pool,bob,'path',premiumPath.revisionId);
  });
  it('free parent cannot add a premium lesson to their own path',async()=>{
    await saveResource(pool,alice,'lesson',free.revisionId);
    await expect(createParentPath(pool,alice,pathDoc([free.revisionId,premium.revisionId],'Mine'))).rejects.toMatchObject({status:403});
    const made=await createParentPath(pool,alice,pathDoc([free.revisionId],'Mine'));
    const loaded=(await myPath(pool,alice,made.pathId))!;
    await expect(saveParentPath(pool,alice,made.pathId,pathDoc([free.revisionId,premium.revisionId],'Mine'),loaded.editVersion)).rejects.toMatchObject({status:403});
  });
  it('the path editor marks saved Premium lessons locked, and the refusal names the lesson',async()=>{
    await saveResource(pool,alice,'lesson',premium.revisionId);await saveResource(pool,bob,'lesson',premium.revisionId);
    const option=async(actor:string)=>(await lessonOptions(pool,actor)).lessons.find(lesson=>lesson.id===premium.revisionId);
    expect(await option(alice)).toMatchObject({premium:true,locked:true});expect(await option(bob)).toMatchObject({premium:true,locked:false});
    await expect(createParentPath(pool,alice,pathDoc([premium.revisionId],'Named'))).rejects.toThrow('“Premium shapes” is a Premium lesson.');
  });
  it('free parent can re-save a path that already holds a premium lesson',async()=>{
    await saveResource(pool,alice,'lesson',later.revisionId);
    const made=await createParentPath(pool,alice,pathDoc([later.revisionId],'Kept'));
    await owner.query('UPDATE lesson SET premium=true WHERE id=$1',[later.lessonId]);
    const loaded=(await myPath(pool,alice,made.pathId))!;
    await expect(saveParentPath(pool,alice,made.pathId,{...pathDoc([later.revisionId],'Kept again')},loaded.editVersion)).resolves.toMatchObject({pathId:made.pathId});
    await owner.query('UPDATE lesson SET premium=false WHERE id=$1',[later.lessonId]);
  });
});

describe('admins choose free or premium',()=>{
  const page=async(by=admin)=>(await ingestImage(pool,store,by,await sharp({create:{width:620,height:877,channels:3,background:'#ffffff'}}).png().toBuffer(),{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
  const draft=async(actor:string,premiumFlag?:boolean)=>{const doc={...emptyLesson(topic),title:'Circles',objectives:['Find a circle'],pages:[{assetId:await page(),alt:'A circle worksheet'}]};return premiumFlag===undefined?doc:{...doc,premium:premiumFlag};};
  it('admin saves premium and it is logged in lesson_change',async()=>{
    const made=await createLesson(pool,admin,await draft(admin,true));lessonIds.push(made.lessonId);
    expect((await owner.query('SELECT premium FROM lesson WHERE id=$1',[made.lessonId])).rows[0].premium).toBe(true);
    await withContentActor(pool,admin,client=>approveForTest(client,made.revisionId));
    const loaded=await getLesson(pool,admin,made.revisionId);expect(loaded.document.premium).toBe(true);
    await saveLesson(pool,admin,made.revisionId,{...loaded.document,premium:false},loaded.editVersion);
    expect((await owner.query('SELECT premium FROM lesson WHERE id=$1',[made.lessonId])).rows[0].premium).toBe(false);
    expect((await owner.query('SELECT fields FROM lesson_change WHERE lesson_id=$1',[made.lessonId])).rows.map(row=>row.fields).flat()).toContain('access');
  });
  it('new lessons are free unless the admin chooses premium',async()=>{
    const made=await createLesson(pool,admin,await draft(admin));lessonIds.push(made.lessonId);
    expect((await getLesson(pool,admin,made.revisionId)).document.premium).toBe(false);
  });
  it('contributed lesson cannot be made premium',async()=>{
    const lessonId=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,true) RETURNING id',[alice,topic])).rows[0].id;lessonIds.push(lessonId);
    const revisionId=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,'Mine',3,5,'[]','') RETURNING id",[lessonId])).rows[0].id;
    const got=await getLesson(pool,alice,revisionId);expect(got.document.premium).toBe(false);
    const loaded={...got,document:{...got.document,objectives:['Find a circle'],pages:[{assetId:await page(alice),alt:'My circle worksheet'}]}};
    await expect(saveLesson(pool,alice,revisionId,{...loaded.document,premium:true},loaded.editVersion)).rejects.toThrow(/Lessons made by parents are always free/);
    await saveLesson(pool,alice,revisionId,{...loaded.document,title:'Mine again'},loaded.editVersion);
  });
  it('admin path premium round-trips and is logged',async()=>{
    const made=await createPath(pool,admin,{...pathDoc([free.revisionId],'Flagged path'),premium:true});pathIds.push(made.pathId);
    const loaded=await getAdminPath(pool,admin,made.revisionId);expect(loaded.document.premium).toBe(true);
    await decidePath(pool,admin,made.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
    const live=await getAdminPath(pool,admin,made.revisionId);
    await savePath(pool,admin,made.revisionId,{...live.document,premium:false},live.editVersion);
    expect((await owner.query('SELECT premium FROM learning_path WHERE id=$1',[made.pathId])).rows[0].premium).toBe(false);
    expect((await owner.query('SELECT fields FROM path_change WHERE path_id=$1',[made.pathId])).rows.map(row=>row.fields).flat()).toContain('access');
  });
  it('parent duplicateLesson rejects with 403',async()=>{
    const lessonId=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,true) RETURNING id',[alice,topic])).rows[0].id;lessonIds.push(lessonId);
    const revisionId=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,'My own',3,5,'[]','') RETURNING id",[lessonId])).rows[0].id;
    await expect(duplicateLesson(pool,alice,revisionId)).rejects.toMatchObject({status:403});
  });
  it('a parent with a rejected lesson is told to make a new one, not to duplicate it',async()=>{
    const lessonId=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,true) RETURNING id',[alice,topic])).rows[0].id;lessonIds.push(lessonId);
    const revisionId=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,'Turned down',3,5,'[]','') RETURNING id",[lessonId])).rows[0].id;
    const loaded=await getLesson(pool,alice,revisionId);
    const legacy=await owner.connect();try{await legacy.query('BEGIN');await legacy.query("SET LOCAL session_replication_role='replica'");await legacy.query("UPDATE lesson_revision SET status='rejected' WHERE id=$1",[revisionId]);await legacy.query('COMMIT');}finally{legacy.release();}
    const attempt=saveLesson(pool,alice,revisionId,{...loaded.document,title:'Again',objectives:['Find a circle'],pages:[{assetId:await page(alice),alt:'My circle worksheet'}]},loaded.editVersion);
    await expect(attempt).rejects.toThrow('This lesson can no longer be edited. Make a new lesson to rework it.');
  });
  it('parent paths cannot be premium',async()=>{
    await expect(createParentPath(pool,alice,{...pathDoc([free.revisionId],'Mine premium'),premium:true})).rejects.toThrow(/Paths made by parents are always free/);
  });
});

describe('premium in what parents see',()=>{
  it('publishedLesson returns premium',async()=>{
    expect((await publishedLesson(pool,premium.lessonId))?.lesson.premium).toBe(true);
    expect((await publishedLesson(pool,free.lessonId))?.lesson.premium).toBe(false);
  });
  it('lesson cards carry premium',async()=>{
    const cards=await withContentActor(pool,null,client=>currentLessonCards(client,[premium.lessonId,free.lessonId]));
    expect(Object.fromEntries(cards.map(card=>[card.lessonId,card.premium]))).toEqual({[premium.lessonId]:true,[free.lessonId]:false});
  });
  it('PathView and its items carry premium',async()=>{
    const open=(await publicPath(pool,freePath.pathId))!;expect(open.premium).toBe(false);
    expect(open.items.map(item=>item.premium)).toEqual([false,true]);
    expect((await publicPath(pool,premiumPath.pathId))!.premium).toBe(true);
  });
});

describe('what each viewer is sent',()=>{
  it('the homepage showcase of a premium lesson has no answers and only page 1 for free viewers',async()=>{
    const data=(await publishedLesson(pool,premium.lessonId))!;
    for(const actor of [null,alice]){const shown=(await landingShowcase(pool,actor,data))!;expect(shown.answers).toEqual([]);expect(shown.pages).toBe(1);}
    const open=(await landingShowcase(pool,bob,data))!;expect(open.answers).toEqual(data.lesson.answers);expect(open.pages).toBe(2);
    const freeData=(await publishedLesson(pool,free.lessonId))!,freeShown=(await landingShowcase(pool,null,freeData))!;
    expect(freeShown.answers).toEqual(freeData.lesson.answers);expect(freeShown.pages).toBe(2);
    expect(await landingShowcase(pool,null,null)).toBeNull();
  });
  it('a free viewer gets no answers for a premium lesson, and audio is locked',async()=>{
    const data=(await publishedLesson(pool,premium.lessonId))!;expect(data.lesson.answers.length).toBeGreaterThan(0);
    const locked=await lessonForViewer(pool,alice,data);
    expect(locked.access).toEqual({locked:true,audioLocked:true,signedIn:true});expect(locked.lesson.answers).toEqual([]);
    expect(data.lesson.answers.length).toBeGreaterThan(0);
    expect((await lessonForViewer(pool,null,data)).access).toEqual({locked:true,audioLocked:true,signedIn:false});
    const open=await lessonForViewer(pool,bob,data);expect(open.access).toEqual({locked:false,audioLocked:false,signedIn:true});expect(open.lesson.answers).toEqual(data.lesson.answers);
  });
  it('a free lesson keeps its answers for everyone, but audio needs Premium',async()=>{
    const data=(await readableLesson(pool,alice,free.revisionId))!;expect(data.lesson.premium).toBe(false);
    const view=await lessonForViewer(pool,alice,data);expect(view.access).toEqual({locked:false,audioLocked:true,signedIn:true});expect(view.lesson.answers).toEqual(data.lesson.answers);
  });
  it('a premium path is locked for free viewers',async()=>{
    const path=(await publicPath(pool,premiumPath.pathId))!;
    expect((await pathForViewer(pool,alice,path)).locked).toBe(true);expect((await pathForViewer(pool,bob,path)).locked).toBe(false);
    expect((await pathForViewer(pool,null,(await publicPath(pool,freePath.pathId))!)).locked).toBe(false);
  });
});
