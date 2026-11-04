import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest,withdrawForTest} from './editorial-helpers';
import {createPath,savePath,duplicatePath,decidePath,getAdminPath,browsePaths,pathsWithLesson,publicPath,relatedPaths,searchWorkshop,workshopQuery} from '@/server/paths/service';
import {saveResource,removeResource,getLibrary} from '@/server/library/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`paths-admin-${randomUUID()}`,alice=`library-a-${randomUUID()}`,bob=`library-b-${randomUUID()}`,subject=`paths-${randomUUID().slice(0,8)}`;
const lessonIds:string[]=[],revisions:string[]=[],extraPaths:string[]=[];let topic:string,pathId:string,pathRevision:string;
const document=()=>({title:'Discover shapes together',description:'A small learning adventure',subjectId:subject,ageMin:3,ageMax:13,goal:'Recognise everyday shapes',prerequisites:['Paper and crayons'],tags:['shapes','Colours'],revisionIds:revisions.slice(0,2)});
beforeAll(async()=>{
  for(const id of [admin,alice,bob])await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  for(let index=0;index<3;index++){
    const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;lessonIds.push(lesson);
    const revision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,3,13,$3,'Explore together') RETURNING id",[lesson,`Shapes ${index}`,JSON.stringify(['Notice shapes'])])).rows[0].id;revisions.push(revision);
    const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revision,admin);await client.query('COMMIT');}finally{client.release();}
    if(index<2)await withContentActor(pool,admin,client=>approveForTest(client,revision));
  }
});
afterAll(async()=>{
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=$1)",[admin]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  if(pathId)await owner.query('DELETE FROM learning_path WHERE id=ANY($1)',[[pathId,...extraPaths]]);
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,alice,bob]]);if(topic)await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});
describe('curated paths and private bookmarks',()=>{
  it('requires admin authoring and approved dependencies; publishes an ordered exact revision',async()=>{
    await expect(createPath(pool,alice,document())).rejects.toMatchObject({status:403});
    await expect(createPath(pool,admin,{...document(),revisionIds:[revisions[2]]})).rejects.toBeDefined();
    const path=await createPath(pool,admin,document());pathId=path.pathId;pathRevision=path.revisionId;
    expect(await publicPath(pool,pathId)).toBeNull();
    expect(await pathsWithLesson(pool,lessonIds[0])).toEqual([]);

    // A tag is needed to publish.
    const untagged=await createPath(pool,admin,{...document(),tags:[]});extraPaths.push(untagged.pathId);
    await expect(decidePath(pool,admin,untagged.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}})).rejects.toThrow(/at least one tag/);
    await decidePath(pool,admin,pathRevision,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
    // Tags are tidied, filter paths and match the search box.
    const ids=async(filters:Parameters<typeof browsePaths>[1])=>(await browsePaths(pool,{subject,...filters})).map(item=>item.pathId);
    expect((await publicPath(pool,pathId))?.tags).toEqual(['shapes','colours']);
    expect(await ids({tag:'colours'})).toEqual([pathId]);expect(await ids({tag:'no-such-tag'})).toEqual([]);
    expect(await ids({q:'COLOUR'})).toEqual([pathId]);expect(await ids({q:'adventure'})).toEqual([pathId]);expect(await ids({q:'100%'})).toEqual([]);
    // Similar paths: shared tags first, and never the path itself.
    const publish=async(doc:ReturnType<typeof document>)=>{const made=await createPath(pool,admin,doc);extraPaths.push(made.pathId);await decidePath(pool,admin,made.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});return made.pathId;};
    const sameSubject=await publish({...document(),title:'Same subject only',tags:['other']}),sharedTags=await publish({...document(),title:'Shared tags',tags:['colours','shapes']});
    expect((await relatedPaths(pool,(await publicPath(pool,pathId))!)).map(item=>item.pathId)).toEqual([sharedTags,sameSubject]);
    expect((await publicPath(pool,pathId))?.items.map(item=>item.revisionId)).toEqual(revisions.slice(0,2));
    expect((await pathsWithLesson(pool,lessonIds[0])).map(item=>item.pathId)).toContain(pathId);expect(await pathsWithLesson(pool,lessonIds[2])).toEqual([]);
  });
  it('edits a published path in place, logs the change and refuses edits that would break it',async()=>{
    // One version per path (migration 0045): saving a published path changes what families see at once.
    const live=await getAdminPath(pool,admin,pathRevision);expect(live.live).toBe(true);
    const saved=await savePath(pool,admin,pathRevision,{...document(),title:'Discover shapes again',revisionIds:[revisions[1],revisions[0]]},live.editVersion);
    expect(saved.revisionId).toBe(pathRevision);
    expect(await publicPath(pool,pathId)).toMatchObject({title:'Discover shapes again',items:[{revisionId:revisions[1]},{revisionId:revisions[0]}]});
    expect((await getAdminPath(pool,admin,pathRevision)).changes[0]).toMatchObject({fields:['title','lessons'],by_me:true});
    await expect(savePath(pool,admin,pathRevision,document(),live.editVersion)).rejects.toMatchObject({status:409});
    // An unpublished lesson, or no tags, would break the published path, so nothing is saved.
    await expect(savePath(pool,admin,pathRevision,{...document(),revisionIds:[revisions[0],revisions[2]]},saved.editVersion)).rejects.toThrow(/published/);
    await expect(savePath(pool,admin,pathRevision,{...document(),tags:[]},saved.editVersion)).rejects.toThrow(/at least one tag/);
    expect((await publicPath(pool,pathId))?.title).toBe('Discover shapes again');
    await savePath(pool,admin,pathRevision,document(),saved.editVersion);
    expect((await publicPath(pool,pathId))?.items.map(item=>item.revisionId)).toEqual(revisions.slice(0,2));
    // Duplicate makes a separate private draft; the original is unchanged.
    const copy=await duplicatePath(pool,admin,pathRevision);extraPaths.push(copy.pathId);
    const draft=await getAdminPath(pool,admin,copy.revisionId);expect(draft).toMatchObject({status:'draft',live:false});expect(draft.document.revisionIds).toEqual(revisions.slice(0,2));
    await savePath(pool,admin,copy.revisionId,{...document(),revisionIds:[revisions[1]]},0);
    expect((await publicPath(pool,pathId))?.items).toHaveLength(2);
  });
  it('finds curated paths in the workshop by words, typos and filters, for reviewers only',async()=>{
    const find=(q:Record<string,string>)=>searchWorkshop(pool,admin,workshopQuery({subject,...q}));
    const all=await find({});expect(all.counts.published).toBe(3);expect(all.counts.draft).toBe(2);
    expect(all.items.find(item=>item.pathId===pathId)).toMatchObject({state:'published',lessons:2,families:0});
    expect((await find({q:'discov colour',state:'published'})).items.map(item=>item.pathId)).toEqual([pathId]);
    expect((await find({q:'discovr'})).items.map(item=>item.pathId)).toContain(pathId);
    expect((await find({state:'draft'})).items.every(item=>item.state==='draft')).toBe(true);
    expect((await find({size:'large'})).items).toEqual([]);expect((await find({age:'13'})).counts.published).toBe(3);
    await expect(searchWorkshop(pool,alice,workshopQuery({}))).rejects.toMatchObject({status:403});
  });
  it('saves once under concurrency, isolates accounts, and prevents forged private bookmarks',async()=>{
    await Promise.all(Array.from({length:4},()=>saveResource(pool,alice,'lesson',revisions[0])));
    await saveResource(pool,alice,'path',pathRevision);
    expect((await getLibrary(pool,alice)).filter(item=>item.kind==='lesson')).toHaveLength(1);expect(await getLibrary(pool,bob)).toEqual([]);
    await expect(saveResource(pool,bob,'lesson',revisions[2])).rejects.toMatchObject({status:404});
    await withContentActor(pool,bob,async client=>{expect((await client.query('SELECT * FROM saved_lesson WHERE user_id=$1',[alice])).rowCount).toBe(0);await expect(client.query('INSERT INTO saved_lesson(user_id,lesson_id,revision_id,title) VALUES($1,$2,$3,$4)',[alice,lessonIds[0],revisions[0],'Forged'])).rejects.toBeDefined();});
  });
  it('retains saved retired versions and exact path dependencies, revoking access after removal',async()=>{
    await withContentActor(pool,admin,async client=>{await client.query("SELECT set_config('rootnest.editorial',$1,true)",[JSON.stringify({action:'unpublish',reason:'Retired for test'})]);await client.query("UPDATE lesson_revision SET visibility='private' WHERE id=$1",[revisions[0]]);});
    expect(await publicPath(pool,pathId)).toBeNull();
    await owner.query('UPDATE lesson SET owner_id=$2 WHERE id=$1',[lessonIds[0],bob]);
    // The editor names each lesson and says why one is not in Explore, even when the picker leaves it out.
    try{const copied=await duplicatePath(pool,admin,pathRevision);extraPaths.push(copied.pathId);const copy=await getAdminPath(pool,admin,copied.revisionId);
      expect(copy.document.revisionIds).toEqual(revisions.slice(0,2));expect(copy.lessons.map(item=>[item.title,item.state])).toEqual([['Shapes 0','retired'],['Shapes 1','published']]);}
    finally{await owner.query('UPDATE lesson SET owner_id=$2 WHERE id=$1',[lessonIds[0],admin]);}
    await withContentActor(pool,alice,async client=>{expect((await client.query('SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).rowCount).toBe(1);});
    await withContentActor(pool,bob,async client=>{expect((await client.query('SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).rowCount).toBe(0);});
    expect((await getLibrary(pool,alice)).find(item=>item.kind==='lesson')?.state).toBe('retired');
    await removeResource(pool,alice,'lesson',lessonIds[0]); // Path still grants this exact approved version.
    await withContentActor(pool,alice,async client=>{expect((await client.query('SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).rowCount).toBe(1);});
    await removeResource(pool,alice,'path',pathId);
    await withContentActor(pool,alice,async client=>{expect((await client.query('SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).rowCount).toBe(0);});
  });
  it('keeps one version per saved lesson, so a saved lesson never offers an update',async()=>{
    await saveResource(pool,alice,'lesson',revisions[1]);expect((await getLibrary(pool,alice)).find(item=>item.id===lessonIds[1])).toMatchObject({revisionId:revisions[1]});
    await expect(owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max) VALUES($1,1,'Shapes second version',3,13)",[lessonIds[1]])).rejects.toMatchObject({code:'23505'});
    await removeResource(pool,alice,'lesson',lessonIds[1]);
  });
  it('blocks withdrawn saved content immediately and leaves an unavailable removable bookmark',async()=>{
    await saveResource(pool,alice,'lesson',revisions[1]);await withContentActor(pool,admin,client=>withdrawForTest(client,revisions[1]));
    expect((await getLibrary(pool,alice))[0].state).toBe('unavailable');
    await withContentActor(pool,alice,async client=>{expect((await client.query('SELECT id FROM lesson_revision WHERE id=$1',[revisions[1]])).rowCount).toBe(0);});
    await removeResource(pool,alice,'lesson',lessonIds[1]);expect(await getLibrary(pool,alice)).toEqual([]);
  });
});
