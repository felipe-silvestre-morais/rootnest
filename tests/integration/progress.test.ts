import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest,withdrawForTest} from './editorial-helpers';
import {createPath,decidePath,copyPathRevision,savePath} from '@/server/paths/service';
import {addToPlan,childPlan,createChild,deleteChild} from '@/server/plans/service';
import {continueLearning,doAgain,lessonChanges,markDone,pathChanges,undoDone,updateAssignment,updatePathEntry} from '@/server/plans/progress';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`progress-admin-${randomUUID()}`,alice=`progress-a-${randomUUID()}`,bob=`progress-b-${randomUUID()}`,moderator=`progress-m-${randomUUID()}`,subject=`progress-${randomUUID().slice(0,8)}`;
const users=[admin,alice,bob,moderator],lessonIds:string[]=[],revisions:string[]=[];let topic:string,path:{pathId:string;revisionId:string},mia:string,leo:string;
const rows=async(actor:string,sql:string,values:unknown[]=[])=>withContentActor(pool,actor,async client=>(await client.query(sql,values)).rows);
async function revision(lesson:string,number:number,title:string,objectives=['Notice shapes']){
  const id=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,$2,$3,3,13,$4,'Explore together') RETURNING id",[lesson,number,title,JSON.stringify(objectives)])).rows[0].id as string;
  const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,id,admin);await client.query('COMMIT');}finally{client.release();}
  await withContentActor(pool,admin,client=>approveForTest(client,id));return id;
}
const plan=async(child=mia)=>(await childPlan(pool,alice,child))!;
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  for(let index=0;index<4;index++){const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;lessonIds.push(lesson);revisions.push(await revision(lesson,1,`Progress shapes ${index}`));}
  path=await createPath(pool,admin,{title:'Progress path',description:'',subjectId:subject,ageMin:3,ageMax:13,goal:'Spot shapes',prerequisites:[],tags:['shapes'],revisionIds:[revisions[0],revisions[1]]});
  await decidePath(pool,admin,path.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
  mia=(await createChild(pool,alice,{nickname:'Mia',age:6})).id;leo=(await createChild(pool,alice,{nickname:'Leo',age:9})).id;
  await addToPlan(pool,alice,{childId:mia,kind:'lesson',revisionId:revisions[2]});await addToPlan(pool,alice,{childId:mia,kind:'path',revisionId:path.revisionId});
  await addToPlan(pool,alice,{childId:leo,kind:'lesson',revisionId:revisions[2]});
});
afterAll(async()=>{
  await owner.query('DELETE FROM child_profile WHERE parent_id=ANY($1)',[users]);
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
  it('marks done, undoes and repeats per assignment without touching other children',async()=>{
    const lesson=(await plan()).entries[0].assignments[0];
    await markDone(pool,alice,lesson.id);let item=(await plan()).entries[0].assignments[0];expect(item).toMatchObject({done:true,completions:1,doneWithEarlier:false});
    expect((await plan(leo)).entries[0].assignments[0].done).toBe(false);
    await undoDone(pool,alice,lesson.id);expect((await plan()).entries[0].assignments[0]).toMatchObject({done:false,completions:0});
    await expect(undoDone(pool,alice,lesson.id)).rejects.toMatchObject({status:409});
    await markDone(pool,alice,lesson.id);await doAgain(pool,alice,lesson.id);
    item=(await plan()).entries[0].assignments[0];expect(item).toMatchObject({done:false,completions:1});
    await markDone(pool,alice,lesson.id);expect((await plan()).entries[0].assignments[0]).toMatchObject({done:true,completions:2});
    expect((await plan()).entries[0]).toMatchObject({done:1,total:1});
  });
  it('offers the next lesson in plan and step order for each child',async()=>{
    const cards=await continueLearning(pool,alice);
    expect(cards.map(card=>card.child.nickname)).toEqual(['Mia','Leo']);
    expect(cards[0].next).toMatchObject({revisionId:revisions[0],from:'Progress path'});expect(cards[0]).toMatchObject({done:1,total:3});
    expect(cards[1].next?.revisionId).toBe(revisions[2]);expect(await continueLearning(pool,bob)).toEqual([]);
  });
});

describe('content updates (Spec 19)',()=>{
  it('shows what a lesson update changes and keeps past completion',async()=>{
    const newer=await revision(lessonIds[2],2,'Progress shapes 2, improved',['Notice shapes','Name corners']);
    const item=(await plan()).entries[0].assignments[0];expect(item.update?.revisionId).toBe(newer);
    const changes=await lessonChanges(pool,alice,item.id,newer);
    expect(changes.changes).toContainEqual({label:'Name',from:'Progress shapes 2',to:'Progress shapes 2, improved'});expect(changes.goalsAdded).toEqual(['Name corners']);
    await expect(lessonChanges(pool,bob,item.id,newer)).rejects.toMatchObject({status:404});
    await expect(updateAssignment(pool,alice,item.id,revisions[3])).rejects.toMatchObject({status:409});
    await updateAssignment(pool,alice,item.id,newer);
    const entry=(await plan()).entries[0];expect(entry.revisionId).toBe(newer);expect(entry.title).toBe('Progress shapes 2, improved');
    expect(entry.assignments[0]).toMatchObject({revisionId:newer,done:true,doneWithEarlier:true,update:null});
    expect((await plan(leo)).entries[0].revisionId).toBe(revisions[2]);
  });
  it('updates a path: keeps progress, adds and retires lessons, and never downgrades',async()=>{
    const before=(await plan()).entries[1];await markDone(pool,alice,before.assignments[0].id);
    const newer1=await revision(lessonIds[1],2,'Progress shapes 1, improved');
    await updateAssignment(pool,alice,before.assignments[1].id,newer1);
    const copy=await copyPathRevision(pool,admin,path.revisionId);
    await savePath(pool,admin,copy.revisionId,{title:'Progress path, revised',description:'',subjectId:subject,ageMin:3,ageMax:13,goal:'Spot shapes',prerequisites:[],tags:['shapes'],revisionIds:[revisions[1],revisions[3]]},0);
    await decidePath(pool,admin,copy.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
    const entry=(await plan()).entries[1];expect(entry.update?.revisionId).toBe(copy.revisionId);
    const changes=await pathChanges(pool,alice,entry.id,copy.revisionId);
    expect(changes.added).toEqual(['Progress shapes 3']);expect(changes.removed).toEqual([{title:'Progress shapes 0',done:true}]);
    expect(changes.changes).toContainEqual({label:'Name',from:'Progress path',to:'Progress path, revised'});
    await updatePathEntry(pool,alice,entry.id,copy.revisionId);
    const after=(await plan()).entries[1];expect(after).toMatchObject({title:'Progress path, revised',update:null,done:0,total:2});
    const active=after.assignments.filter(item=>!item.retired),retired=after.assignments.filter(item=>item.retired);
    expect(active.map(item=>[item.position,item.revisionId])).toEqual([[1,newer1],[2,revisions[3]]]);
    expect(retired.map(item=>[item.revisionId,item.completions])).toEqual([[revisions[0],1]]);
    await expect(updatePathEntry(pool,alice,entry.id,path.revisionId)).rejects.toMatchObject({status:409});
    await expect(markDone(pool,alice,retired[0].id)).rejects.toBeDefined();
  });
  it('skips withdrawn lessons, refuses to complete them and deletes progress with the child',async()=>{
    await withContentActor(pool,admin,client=>withdrawForTest(client,revisions[3]));
    const item=(await plan()).entries[1].assignments.find(row=>row.revisionId===revisions[3])!;expect(item.state).toBe('unavailable');
    await expect(markDone(pool,alice,item.id)).rejects.toMatchObject({status:409});
    expect((await continueLearning(pool,alice))[0].next?.revisionId).not.toBe(revisions[3]);
    await deleteChild(pool,alice,mia);
    expect((await owner.query('SELECT count(*)::int AS n FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id JOIN curriculum c ON c.id=e.curriculum_id WHERE c.child_id=$1',[mia])).rows[0].n).toBe(0);
  });
});
