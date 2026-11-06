import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest} from './editorial-helpers';
import {createPath,decidePath,getAdminPath,browsePaths,searchWorkshop,workshopQuery} from '@/server/paths/service';
import {deletePath,pathDeletePlan} from '@/server/paths/delete';
import {saveResource,getLibrary} from '@/server/library/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`delete-admin-${randomUUID()}`,moderator=`delete-mod-${randomUUID()}`,alice=`delete-parent-${randomUUID()}`,subject=`delete-${randomUUID().slice(0,8)}`;
const lessonIds:string[]=[],revisions:string[]=[],paths:string[]=[];let topic:string;
const publish={action:'publish',checklist:{sequence:true,ageFit:true,goal:true}};
const document=(revisionIds:string[],title='Shapes all around')=>({title,description:'A small learning adventure',subjectId:subject,ageMin:3,ageMax:13,goal:'Recognise everyday shapes',prerequisites:[],tags:['shapes'],revisionIds});
const status=async(index:number)=>(await owner.query('SELECT status,visibility FROM lesson_revision WHERE id=$1',[revisions[index]])).rows[0] as {status:string;visibility:string}|undefined;
beforeAll(async()=>{
  for(const id of [admin,moderator,alice])await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  // 0, 1 and 3 are published Rootnest lessons, 2 is a draft and 4 is a parent's published lesson.
  for(let index=0;index<5;index++){
    const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,$3) RETURNING id',[index===4?alice:admin,topic,index===4])).rows[0].id;lessonIds.push(lesson);
    const revision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,3,13,$3,'Explore together') RETURNING id",[lesson,`Shapes ${index}`,JSON.stringify(['Notice shapes'])])).rows[0].id;revisions.push(revision);
    const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revision,index===4?alice:admin);await client.query('COMMIT');}finally{client.release();}
    if(index===4)await owner.query("INSERT INTO contribution_agreement(revision_id,user_id,terms_version,own_work,rights_transfer) VALUES($1,$2,'rootnest-contribution-2026-10',true,true)",[revision,alice]);
    if(index!==2)await withContentActor(pool,admin,client=>approveForTest(client,revision));
  }
});
afterAll(async()=>{
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=ANY($1)",[paths]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query('DELETE FROM generation_request WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM learning_path WHERE id=ANY($1)',[paths]);await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,moderator,alice]]);if(topic)await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});
describe('deleting a Rootnest path',()=>{
  it('erases a path that was never published and removes only its own lessons',async()=>{
    const other=await createPath(pool,admin,document([revisions[3]],'Another path'));paths.push(other.pathId);
    const draft=await createPath(pool,admin,document([revisions[0],revisions[3],revisions[4]]));paths.push(draft.pathId);
    // A planned lesson whose AI draft is lesson 2.
    const planned=(await owner.query("INSERT INTO path_planned_lesson(path_id,position,title,description) VALUES($1,1,'Circles','Find circles') RETURNING id",[draft.pathId])).rows[0].id;
    await owner.query("INSERT INTO generation_request(owner_id,status,input,provider,prompt_version,revision_id) VALUES($1,'ready_for_review',$2,'fake','test',$3)",[admin,JSON.stringify({plannedLessonId:planned}),revisions[2]]);
    await expect(pathDeletePlan(pool,moderator,draft.revisionId)).rejects.toMatchObject({status:403});
    await expect(deletePath(pool,moderator,draft.revisionId,true)).rejects.toMatchObject({status:403});
    expect(await pathDeletePlan(pool,admin,draft.revisionId)).toEqual({title:'Shapes all around',published:false,families:0,lessons:{remove:1,withdraw:1,keptElsewhere:1,keptParents:1}});
    const result=await deletePath(pool,admin,draft.revisionId,true);
    expect(result).toMatchObject({deleted:true,hidden:false,lessonsDeleted:1,lessonsWithdrawn:1});
    expect((await owner.query('SELECT FROM learning_path WHERE id=$1',[draft.pathId])).rowCount).toBe(0);
    expect(await status(2)).toBeUndefined();expect((await status(0))?.status).toBe('withdrawn');
    expect(await status(3)).toEqual({status:'approved',visibility:'public'});expect(await status(4)).toEqual({status:'approved',visibility:'public'});
    await expect(deletePath(pool,admin,draft.revisionId,true)).rejects.toMatchObject({status:404});
  });
  it('keeps a published path for the families using it and leaves its lessons when asked to',async()=>{
    const live=await createPath(pool,admin,document([revisions[1]],'Squares everywhere'));paths.push(live.pathId);
    await decidePath(pool,admin,live.revisionId,publish);await saveResource(pool,alice,'path',live.revisionId);
    expect(await pathDeletePlan(pool,admin,live.revisionId)).toMatchObject({published:true,families:1,lessons:{remove:0,withdraw:1}});
    // Not while AI is drawing its cover.
    const cover=(await owner.query("INSERT INTO generation_request(owner_id,status,input,provider,prompt_version) VALUES($1,'queued',$2,'fake','test') RETURNING id",[admin,JSON.stringify({kind:'path_cover',pathRevisionId:live.revisionId})])).rows[0].id;
    await expect(deletePath(pool,admin,live.revisionId,false)).rejects.toThrow(/AI is still working/);
    await owner.query('DELETE FROM generation_request WHERE id=$1',[cover]);
    expect(await deletePath(pool,admin,live.revisionId,false)).toMatchObject({hidden:true,lessonsDeleted:0,lessonsWithdrawn:0});
    expect((await owner.query('SELECT removed_at IS NOT NULL AS removed FROM learning_path WHERE id=$1',[live.pathId])).rows[0].removed).toBe(true);
    expect((await browsePaths(pool,{subject})).map(path=>path.pathId)).not.toContain(live.pathId);
    expect((await getLibrary(pool,alice)).some(item=>item.kind==='path'&&item.id===live.pathId)).toBe(true);
    await expect(getAdminPath(pool,admin,live.revisionId)).rejects.toMatchObject({status:404});
    for(const actor of [admin,moderator])expect((await searchWorkshop(pool,actor,workshopQuery({q:'Squares everywhere'}))).items.map(item=>item.pathId)).not.toContain(live.pathId);
    expect(await status(1)).toEqual({status:'approved',visibility:'public'});
    await expect(deletePath(pool,admin,live.revisionId,true)).rejects.toMatchObject({status:404});
  });
});
