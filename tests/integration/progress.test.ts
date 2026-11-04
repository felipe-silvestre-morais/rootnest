import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest,withdrawForTest} from './editorial-helpers';
import {createPath,decidePath,getAdminPath,savePath} from '@/server/paths/service';
import {addToPlan,myPlan} from '@/server/plans/service';
import {doAgain,markDone,undoDone} from '@/server/plans/progress';
import {getLesson,saveLesson} from '@/server/authoring/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`progress-admin-${randomUUID()}`,alice=`progress-a-${randomUUID()}`,bob=`progress-b-${randomUUID()}`,moderator=`progress-m-${randomUUID()}`,subject=`progress-${randomUUID().slice(0,8)}`;
const users=[admin,alice,bob,moderator],lessonIds:string[]=[],revisions:string[]=[];let topic:string,path:{pathId:string;revisionId:string};
const rows=async(actor:string,sql:string,values:unknown[]=[])=>withContentActor(pool,actor,async client=>(await client.query(sql,values)).rows);
async function revision(lesson:string,title:string){
  const id=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,3,13,$3,'Explore together') RETURNING id",[lesson,title,JSON.stringify(['Notice shapes'])])).rows[0].id as string;
  const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,id,admin);await client.query('COMMIT');}finally{client.release();}
  await withContentActor(pool,admin,client=>approveForTest(client,id));return id;
}
const plan=()=>myPlan(pool,alice);
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  for(let index=0;index<4;index++){const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;lessonIds.push(lesson);revisions.push(await revision(lesson,`Progress shapes ${index}`));}
  path=await createPath(pool,admin,{title:'Progress path',description:'',subjectId:subject,ageMin:3,ageMax:13,goal:'Spot shapes',prerequisites:[],tags:['shapes'],revisionIds:[revisions[0],revisions[1]]});
  await decidePath(pool,admin,path.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
  await addToPlan(pool,alice,{kind:'lesson',revisionId:revisions[2]});await addToPlan(pool,alice,{kind:'path',revisionId:path.revisionId});
});
afterAll(async()=>{
  await owner.query('DELETE FROM curriculum WHERE parent_id=ANY($1)',[users]);
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=$1",[path.pathId]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query('DELETE FROM learning_path WHERE id=$1',[path.pathId]);await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});

describe('assignments and progress (Spec 18)',()=>{
  it('creates ordered assignments with each entry, private to the parent',async()=>{
    const entries=(await plan()).entries;
    expect(entries[0].assignments.map(item=>item.revisionId)).toEqual([revisions[2]]);
    expect(entries[1].assignments.map(item=>[item.position,item.revisionId])).toEqual([[1,revisions[0]],[2,revisions[1]]]);
    for(const actor of [bob,moderator,admin]){expect(await rows(actor,'SELECT * FROM assigned_lesson')).toEqual([]);expect(await rows(actor,'SELECT * FROM lesson_completion')).toEqual([]);}
    await expect(markDone(pool,bob,entries[0].assignments[0].id)).rejects.toMatchObject({status:404});
    await expect(rows(bob,'INSERT INTO lesson_completion(assignment_id,lesson_revision_id) VALUES($1,$2)',[entries[0].assignments[0].id,revisions[2]])).rejects.toBeDefined();
    await expect(rows(alice,'UPDATE assigned_lesson SET position=9')).rejects.toBeDefined();
  });
  it('marks done, undoes and repeats per assignment',async()=>{
    const lesson=(await plan()).entries[0].assignments[0];
    await markDone(pool,alice,lesson.id);let item=(await plan()).entries[0].assignments[0];expect(item).toMatchObject({done:true,completions:1});
    await undoDone(pool,alice,lesson.id);expect((await plan()).entries[0].assignments[0]).toMatchObject({done:false,completions:0});
    await expect(undoDone(pool,alice,lesson.id)).rejects.toMatchObject({status:409});
    await markDone(pool,alice,lesson.id);await doAgain(pool,alice,lesson.id);
    item=(await plan()).entries[0].assignments[0];expect(item).toMatchObject({done:false,completions:1});
    await markDone(pool,alice,lesson.id);expect((await plan()).entries[0].assignments[0]).toMatchObject({done:true,completions:2});
    expect((await plan()).entries[0]).toMatchObject({done:1,total:1});
  });
});

describe('content updates (Spec 19)',()=>{
  it('shows an admin change to a planned lesson straight away and keeps past completion',async()=>{
    const live=await getLesson(pool,admin,revisions[2]);
    await saveLesson(pool,admin,revisions[2],{...live.document,title:'Progress shapes 2, improved',objectives:['Notice shapes','Name corners']},live.editVersion);
    const entry=(await plan()).entries[0];expect(entry).toMatchObject({revisionId:revisions[2],title:'Progress shapes 2, improved'});
    expect(entry.assignments[0]).toMatchObject({revisionId:revisions[2],title:'Progress shapes 2, improved',done:true,completions:2});
  });
  it('follows a live path edit: keeps done lessons, adds new ones, drops untouched ones',async()=>{
    const before=(await plan()).entries[1];await markDone(pool,alice,before.assignments[0].id);
    const live=await getAdminPath(pool,admin,path.revisionId);
    await savePath(pool,admin,path.revisionId,{title:'Progress path, revised',description:'',subjectId:subject,ageMin:3,ageMax:13,goal:'Spot shapes',prerequisites:[],tags:['shapes'],revisionIds:[revisions[1],revisions[3]]},live.editVersion);
    const after=(await plan()).entries[1];expect(after).toMatchObject({revisionId:path.revisionId,title:'Progress path, revised',done:0,total:2});
    const active=after.assignments.filter(item=>!item.retired),retired=after.assignments.filter(item=>item.retired);
    expect(active.map(item=>[item.position,item.revisionId])).toEqual([[1,revisions[1]],[2,revisions[3]]]);
    expect(retired.map(item=>[item.revisionId,item.completions])).toEqual([[revisions[0],1]]);
    await expect(markDone(pool,alice,retired[0].id)).rejects.toBeDefined();
    // A scheduled lesson stays on its day even when the path drops it; putting it back reuses the same assignment.
    const scheduled=active[1];await withContentActor(pool,alice,async client=>{await client.query("SELECT schedule_assignment($1,'2026-12-01T10:00')",[scheduled.id]);});
    const next=await getAdminPath(pool,admin,path.revisionId);
    await savePath(pool,admin,path.revisionId,{...next.document,revisionIds:[revisions[1]]},next.editVersion);
    expect((await plan()).entries[1].assignments.find(item=>item.id===scheduled.id)).toMatchObject({scheduledFor:'2026-12-01T10:00'});
    const again=await getAdminPath(pool,admin,path.revisionId);
    await savePath(pool,admin,path.revisionId,{...again.document,revisionIds:[revisions[1],revisions[3]]},again.editVersion);
    expect((await plan()).entries[1].assignments.filter(item=>!item.retired).map(item=>item.id)).toEqual([active[0].id,scheduled.id]);
  });
  it('shows withdrawn lessons as unavailable and refuses to complete them',async()=>{
    await withContentActor(pool,admin,client=>withdrawForTest(client,revisions[3]));
    const item=(await plan()).entries[1].assignments.find(row=>row.revisionId===revisions[3])!;expect(item.state).toBe('unavailable');
    await expect(markDone(pool,alice,item.id)).rejects.toMatchObject({status:409});
  });
});
