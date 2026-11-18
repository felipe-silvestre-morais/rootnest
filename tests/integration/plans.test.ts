import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest} from './editorial-helpers';
import {createPath,decidePath,publicPath,searchWorkshop,workshopQuery} from '@/server/paths/service';
import {createParentPath,deleteParentPath,myPath,myPaths,saveParentPath,shareParentPath,stopSharingParentPath} from '@/server/paths/parent';
import {browsePaths} from '@/server/paths/service';
import {saveResource} from '@/server/library/service';
import {deleteContribution} from '@/server/contributions/service';
import {addToPlan,inPlan,myPlan,removeEntry,scheduleAssignment,schedulePath} from '@/server/plans/service';
import {markDone} from '@/server/plans/progress';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`plans-admin-${randomUUID()}`,alice=`plans-a-${randomUUID()}`,bob=`plans-b-${randomUUID()}`,moderator=`plans-m-${randomUUID()}`,carol=`plans-c-${randomUUID()}`,subject=`plans-${randomUUID().slice(0,8)}`;
const users=[admin,alice,bob,moderator,carol],lessonIds:string[]=[],revisions:string[]=[];let topic:string,curated:{pathId:string;revisionId:string},own:{pathId:string;revisionId:string};
const doc=(revisionIds:string[],extra={})=>({title:'Our shape walk',description:'',subjectId:subject,ageMin:4,ageMax:8,goal:'',prerequisites:[],tags:['shapes'],revisionIds,...extra});
const rows=async(actor:string,sql:string,values:unknown[]=[])=>withContentActor(pool,actor,async client=>(await client.query(sql,values)).rows);
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  for(let index=0;index<4;index++){
    const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;lessonIds.push(lesson);
    const revision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,3,13,$3,'Explore together') RETURNING id",[lesson,`Plan shapes ${index}`,JSON.stringify(['Notice shapes'])])).rows[0].id;revisions.push(revision);
    const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revision,admin);await client.query('COMMIT');}finally{client.release();}
    if(index<3)await withContentActor(pool,admin,client=>approveForTest(client,revision));
  }
  curated=await createPath(pool,admin,{title:'Curated shapes',description:'',subjectId:subject,ageMin:3,ageMax:13,goal:'Spot shapes',prerequisites:[],tags:['shapes'],revisionIds:revisions.slice(0,2)});
  await decidePath(pool,admin,curated.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
  // Parents build paths from lessons saved in their library (Spec 16).
  for(const revision of revisions.slice(0,3))await saveResource(pool,alice,'lesson',revision);
  await saveResource(pool,carol,'lesson',revisions[1]);
});
afterAll(async()=>{
  await owner.query('DELETE FROM curriculum WHERE parent_id=ANY($1)',[users]);
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  // Shared parent versions are published, so they are reset like the curated path before deletion.
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=$1 OR path_id IN (SELECT id FROM learning_path WHERE kind='parent' AND (owner_id=ANY($2) OR adapted_from_path_id=$1))",[curated.pathId,users]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query("DELETE FROM learning_path WHERE kind='parent' AND owner_id=ANY($1)",[users]);
  await owner.query('DELETE FROM learning_path WHERE id=$1',[curated.pathId]);await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});

describe('parent-created paths',()=>{
  it('creates and edits private paths in place, and keeps the note on paths adapted before copying was removed',async()=>{
    await expect(createParentPath(pool,alice,doc([revisions[3]]))).rejects.toMatchObject({status:409});
    await expect(createParentPath(pool,bob,doc([revisions[0]]))).rejects.toMatchObject({status:409});
    own=await createParentPath(pool,alice,doc([revisions[0],revisions[2]]));
    // Parents can no longer adapt paths (18 November 2026); one adapted earlier keeps its provenance.
    const adapted=await createParentPath(pool,alice,doc(revisions.slice(0,2),{title:'Curated shapes'}));
    // Provenance is fixed by a trigger, so write the old data the way adaptPath once did, with triggers off for this statement.
    const legacy=await owner.connect();try{await legacy.query('BEGIN');await legacy.query("SET LOCAL session_replication_role='replica'");
      await legacy.query('UPDATE learning_path SET adapted_from_path_id=$2,adapted_from_revision_id=$3,adapted_from_title=$4,adapted_from_parent=false WHERE id=$1',[adapted.pathId,curated.pathId,curated.revisionId,'Curated shapes']);await legacy.query('COMMIT');}
    finally{legacy.release();}
    const copy=await myPath(pool,alice,adapted.pathId);
    expect(copy?.adaptedFrom).toBe('Curated shapes');expect(copy?.adaptedFromHref?.pathId).toBe(curated.pathId);expect(copy?.document.revisionIds).toEqual(revisions.slice(0,2));
    await expect(saveParentPath(pool,alice,adapted.pathId,doc([revisions[1]]),copy!.editVersion+5)).rejects.toMatchObject({status:409});
    const second=await saveParentPath(pool,alice,adapted.pathId,doc([revisions[1],revisions[0]],{title:'Our version'}),copy!.editVersion);
    expect(second).toMatchObject({revisionId:adapted.revisionId,editVersion:copy!.editVersion+1});
    expect((await publicPath(pool,curated.pathId))?.items.map(item=>item.revisionId)).toEqual(revisions.slice(0,2));
    expect((await myPath(pool,alice,adapted.pathId))?.document).toMatchObject({title:'Our version',revisionIds:[revisions[1],revisions[0]]});
    expect((await owner.query('SELECT count(*)::int AS n FROM path_revision WHERE path_id=$1',[adapted.pathId])).rows[0].n).toBe(1);
    expect((await myPaths(pool,alice)).map(path=>path.pathId).sort()).toEqual([own.pathId,adapted.pathId].sort());
    await deleteParentPath(pool,alice,adapted.pathId);expect(await myPath(pool,alice,adapted.pathId)).toBeNull();
  });
  it('enforces sealing, privacy and the parent kind in the database',async()=>{
    await withContentActor(pool,alice,async client=>{
      for(const sql of [`UPDATE path_revision SET title='Changed' WHERE id='${own.revisionId}'`,`DELETE FROM path_item WHERE path_revision_id='${own.revisionId}'`]){
        await client.query('SAVEPOINT s');await expect(client.query(sql)).rejects.toMatchObject({code:'23514'});await client.query('ROLLBACK TO SAVEPOINT s');}
      const forced=(await client.query("INSERT INTO learning_path(owner_id,subject_id,kind) VALUES($1,$2,'curated') RETURNING id,kind",[alice,subject])).rows[0];
      expect(forced.kind).toBe('parent');await client.query('DELETE FROM learning_path WHERE id=$1',[forced.id]);
    });
    await expect(withContentActor(pool,alice,async client=>{const path=(await client.query("INSERT INTO learning_path(owner_id,subject_id) VALUES($1,$2) RETURNING id",[alice,subject])).rows[0].id;
      await client.query("INSERT INTO path_revision(path_id,revision_number,title,age_min,age_max) VALUES($1,1,'Unsealed',3,5)",[path]);})).rejects.toMatchObject({code:'23514'});
    for(const actor of [bob,moderator]){
      expect(await myPath(pool,actor,own.pathId)).toBeNull();
      expect(await rows(actor,'SELECT id FROM path_revision WHERE path_id=$1',[own.pathId])).toEqual([]);
      expect(await rows(actor,'UPDATE learning_path SET subject_id=subject_id WHERE id=$1 RETURNING id',[own.pathId])).toEqual([]);
    }
    expect((await searchWorkshop(pool,moderator,workshopQuery({q:'shape walk'}))).items.some(item=>item.pathId===own.pathId)).toBe(false);
    // Admins see every parent path (migration 0047); it is still not in the admin's own My paths.
    expect(await myPath(pool,admin,own.pathId)).toBeNull();expect(await rows(admin,'SELECT id FROM path_revision WHERE path_id=$1',[own.pathId])).toHaveLength(1);
    expect((await searchWorkshop(pool,admin,workshopQuery({q:'shape walk'}))).items.some(item=>item.pathId===own.pathId)).toBe(true);
  });
});

describe('one calendar per account',()=>{
  it('keeps a plan private to its account and creates it with the first item',async()=>{
    expect((await myPlan(pool,alice)).entries).toEqual([]);
    await addToPlan(pool,alice,{kind:'lesson',revisionId:revisions[0]});
    for(const actor of [bob,moderator,admin]){
      expect((await myPlan(pool,actor)).entries).toEqual([]);
      for(const table of ['curriculum','curriculum_entry'])expect(await rows(actor,`SELECT * FROM ${table}`)).toEqual([]);
    }
    await expect(rows(bob,'INSERT INTO curriculum(parent_id) VALUES($1)',[alice])).rejects.toBeDefined();
    expect((await owner.query('SELECT count(*)::int AS n FROM curriculum WHERE parent_id=$1',[alice])).rows[0].n).toBe(1);
  });
  it('adds only available, checked lessons and paths, once, pinned to their revision',async()=>{
    await expect(addToPlan(pool,alice,{kind:'lesson',revisionId:revisions[0]})).rejects.toMatchObject({status:409});
    await expect(addToPlan(pool,bob,{kind:'lesson',revisionId:revisions[3]})).rejects.toMatchObject({status:404});
    await addToPlan(pool,alice,{kind:'path',revisionId:curated.revisionId});
    await addToPlan(pool,alice,{kind:'path',revisionId:own.revisionId});
    await expect(addToPlan(pool,bob,{kind:'path',revisionId:own.revisionId})).rejects.toBeDefined();
    const plan=await myPlan(pool,alice),planId=(await owner.query('SELECT id FROM curriculum WHERE parent_id=$1',[alice])).rows[0].id;
    expect(plan.entries.map(entry=>entry.revisionId)).toEqual([revisions[0],curated.revisionId,own.revisionId]);
    expect(plan.entries[1].assignments.map(item=>item.revisionId)).toEqual(revisions.slice(0,2));expect(plan.entries[2].own).toBe(true);
    await expect(rows(alice,'INSERT INTO curriculum_entry(curriculum_id,position,lesson_id,lesson_revision_id,path_id,path_revision_id) VALUES($1,9,$2,$3,$4,$5)',[planId,lessonIds[1],revisions[1],curated.pathId,curated.revisionId])).rejects.toMatchObject({code:'23514'});
    await expect(rows(alice,'UPDATE curriculum_entry SET lesson_revision_id=$2 WHERE id=$1',[plan.entries[0].id,revisions[1]])).rejects.toMatchObject({code:'23514'});

    // Editing a planned path changes the plan too: a lesson that was not started or scheduled leaves it.
    const edited=await saveParentPath(pool,alice,own.pathId,doc([revisions[2]]),(await myPath(pool,alice,own.pathId))!.editVersion);
    expect(edited.revisionId).toBe(own.revisionId);
    expect((await myPlan(pool,alice)).entries[2].assignments.map(item=>item.revisionId)).toEqual([revisions[2]]);
    await expect(deleteParentPath(pool,alice,own.pathId)).rejects.toMatchObject({status:409});
    expect(await inPlan(pool,alice,'lesson',lessonIds[0])).toBe(true);expect(await inPlan(pool,alice,'lesson',lessonIds[2])).toBe(false);
  });
  it('puts lessons on dates and clock times, privately, without shifting them',async()=>{
    const [lesson,path]=(await myPlan(pool,alice)).entries,item=lesson.assignments[0];
    await scheduleAssignment(pool,alice,item.id,'2026-11-04T09:30');
    expect((await myPlan(pool,alice)).entries[0].assignments[0].scheduledFor).toBe('2026-11-04T09:30');
    await expect(scheduleAssignment(pool,bob,item.id,'2026-11-05T10:00')).rejects.toMatchObject({status:404});
    await expect(rows(bob,"SELECT schedule_assignment($1,'2026-11-05T10:00')",[item.id])).rejects.toMatchObject({code:'42501'});
    await expect(rows(alice,"UPDATE assigned_lesson SET scheduled_for='2026-11-05T10:00'")).rejects.toBeDefined();
    await scheduleAssignment(pool,alice,item.id,null);expect((await myPlan(pool,alice)).entries[0].assignments[0].scheduledFor).toBeNull();

    await markDone(pool,alice,path.assignments[0].id);
    await schedulePath(pool,alice,path.id,{start:'2026-11-03',weekdays:[0,2],time:'16:00'});
    expect((await myPlan(pool,alice)).entries[1].assignments.map(row=>row.scheduledFor)).toEqual([null,'2026-11-04T16:00']);
    await expect(schedulePath(pool,bob,path.id,{start:'2026-11-03',weekdays:[0],time:'16:00'})).rejects.toMatchObject({status:404});
  });
  it('removes and undoes, and keeps retired lessons usable from the plan',async()=>{
    const before=(await myPlan(pool,alice)).entries;
    const removed=await removeEntry(pool,alice,before[0].id);expect((await myPlan(pool,alice)).entries).toHaveLength(2);
    await addToPlan(pool,alice,{kind:removed.kind,revisionId:removed.revisionId,position:removed.position});
    expect((await myPlan(pool,alice)).entries.map(entry=>entry.revisionId)).toEqual([revisions[0],curated.revisionId,own.revisionId]);
    await expect(removeEntry(pool,bob,before[1].id)).rejects.toMatchObject({status:404});

    await withContentActor(pool,admin,async client=>{await client.query("SELECT set_config('entrello.editorial',$1,true)",[JSON.stringify({action:'unpublish',reason:'Retired for test'})]);await client.query("UPDATE lesson_revision SET visibility='private' WHERE id=$1",[revisions[0]]);});
    const entry=(await myPlan(pool,alice)).entries.find(item=>item.revisionId===revisions[0]);expect(entry?.state).toBe('retired');
    expect(await rows(alice,'SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).toHaveLength(1);
    expect(await rows(bob,'SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).toEqual([]);
  });
  it('lets a parent plan and finish their own unreviewed lesson, for them alone',async()=>{
    const lesson=(await withContentActor(pool,bob,async client=>(await client.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,true) RETURNING id',[bob,topic])).rows[0].id)) as string;
    const revision=(await withContentActor(pool,bob,async client=>(await client.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max) VALUES($1,1,'My own draft',3,13) RETURNING id",[lesson])).rows[0].id)) as string;
    await addToPlan(pool,bob,{kind:'lesson',revisionId:revision,at:'2026-11-06T17:00'});
    await expect(addToPlan(pool,alice,{kind:'lesson',revisionId:revision})).rejects.toMatchObject({status:404});
    const entry=(await myPlan(pool,bob)).entries[0];expect(entry).toMatchObject({title:'My own draft',state:'available'});expect(entry.assignments[0]).toMatchObject({draft:true,state:'available',scheduledFor:'2026-11-06T17:00'});
    await markDone(pool,bob,entry.assignments[0].id);expect((await myPlan(pool,bob)).entries[0].done).toBe(1);
    await deleteContribution(pool,bob,revision);expect((await myPlan(pool,bob)).entries).toEqual([]);
  });
  it('deletes the plan with the account',async()=>{
    const carolPath=await createParentPath(pool,carol,doc([revisions[1]]));
    await addToPlan(pool,carol,{kind:'path',revisionId:carolPath.revisionId});
    await owner.query('DELETE FROM auth_user WHERE id=$1',[carol]);
    expect((await owner.query('SELECT count(*)::int AS n FROM curriculum WHERE parent_id=$1',[carol])).rows[0].n).toBe(0);
    expect((await owner.query('SELECT count(*)::int AS n FROM learning_path WHERE id=$1',[carolPath.pathId])).rows[0].n).toBe(0);
  });
});

describe('sharing parent paths with the community',()=>{
  let shared:{pathId:string;revisionId:string};
  it('shares without editorial review, only by the owner, and lets other families use it',async()=>{
    shared=await createParentPath(pool,alice,doc([revisions[2]],{title:'Shared shapes'}));
    expect(await rows(bob,"UPDATE path_revision SET status='approved',visibility='public' WHERE id=$1 RETURNING id",[shared.revisionId])).toEqual([]);
    expect(await publicPath(pool,shared.pathId)).toBeNull();
    // Shared paths skip editorial review, so tags are required and moderated like the other text.
    const untagged=await createParentPath(pool,alice,doc([revisions[2]],{title:'No tags yet',tags:[]}));
    await expect(shareParentPath(pool,alice,untagged.pathId,(await myPath(pool,alice,untagged.pathId))!.editVersion)).rejects.toThrow(/at least one tag/);
    expect((await myPath(pool,alice,untagged.pathId))?.share.problems.join()).toMatch(/at least one tag/);
    const linked=await createParentPath(pool,alice,doc([revisions[2]],{title:'Sneaky tag',tags:['free stuff'],goal:''}));
    expect((await myPath(pool,alice,linked.pathId))?.share.problems).toEqual([]);
    await owner.query('ALTER TABLE path_revision DISABLE TRIGGER USER');try{await owner.query("UPDATE path_revision SET tags='[\"see https://example.test\"]' WHERE id=$1",[linked.revisionId]);}finally{await owner.query('ALTER TABLE path_revision ENABLE TRIGGER USER');}
    await expect(shareParentPath(pool,alice,linked.pathId,(await myPath(pool,alice,linked.pathId))!.editVersion)).rejects.toMatchObject({status:409});
    await deleteParentPath(pool,alice,untagged.pathId);await deleteParentPath(pool,alice,linked.pathId);
    await expect(shareParentPath(pool,alice,shared.pathId,99)).rejects.toMatchObject({status:409});
    await shareParentPath(pool,alice,shared.pathId,(await myPath(pool,alice,shared.pathId))!.editVersion);
    const view=await publicPath(pool,shared.pathId);expect(view?.byParent).toBe(true);expect(view?.items.map(item=>item.revisionId)).toEqual([revisions[2]]);
    expect((await browsePaths(pool,{from:'parents'})).some(path=>path.pathId===shared.pathId)).toBe(true);
    expect((await browsePaths(pool,{from:'entrello'})).some(path=>path.pathId===shared.pathId)).toBe(false);
    await addToPlan(pool,bob,{kind:'path',revisionId:shared.revisionId});
    await saveResource(pool,bob,'path',shared.revisionId);
  });
  it('edits a shared path in place but refuses links, contact details or lessons not in Explore',async()=>{
    const current=(await myPath(pool,alice,shared.pathId))!.editVersion;
    await expect(saveParentPath(pool,alice,shared.pathId,doc([revisions[2]],{title:'Shapes, more at www.example.com'}),current)).rejects.toThrow(/This path is shared/);
    await expect(saveParentPath(pool,alice,shared.pathId,doc([revisions[2]],{tags:[]}),current)).rejects.toThrow(/at least one tag/);
    expect((await publicPath(pool,shared.pathId))?.title).toBe('Shared shapes');
    const clean=await saveParentPath(pool,alice,shared.pathId,doc([revisions[2]],{title:'Shared shapes, second walk'}),current);
    expect(clean.revisionId).toBe(shared.revisionId);expect((await publicPath(pool,shared.pathId))?.title).toBe('Shared shapes, second walk');
    expect((await myPlan(pool,bob)).entries.find(item=>item.identityId===shared.pathId)?.title).toBe('Shared shapes, second walk');
  });
  it('lets moderators stop sharing for good while families keep their copy',async()=>{
    await expect(rows(bob,'SELECT stop_sharing_path($1,$2)',[shared.pathId,'Not suitable'])).rejects.toMatchObject({code:'42501'});
    await rows(moderator,'SELECT stop_sharing_path($1,$2)',[shared.pathId,'Unsuitable sequence']);
    expect(await publicPath(pool,shared.pathId)).toBeNull();
    await expect(shareParentPath(pool,alice,shared.pathId,(await myPath(pool,alice,shared.pathId))!.editVersion)).rejects.toMatchObject({status:409});
    expect((await myPath(pool,alice,shared.pathId))?.share.blocked).toBe('Unsuitable sequence');
    const entry=(await myPlan(pool,bob)).entries.find(item=>item.identityId===shared.pathId);
    expect(entry?.state).toBe('retired');expect(entry?.assignments).toHaveLength(1);
  });
  it('removes a once-shared path from My paths instead of erasing what families use',async()=>{
    await saveResource(pool,alice,'lesson',revisions[1]);
    const other=await createParentPath(pool,alice,doc([revisions[1]],{title:'Short walk'}));await shareParentPath(pool,alice,other.pathId,(await myPath(pool,alice,other.pathId))!.editVersion);
    await stopSharingParentPath(pool,alice,other.pathId);expect(await publicPath(pool,other.pathId)).toBeNull();
    await deleteParentPath(pool,alice,shared.pathId);expect(await myPath(pool,alice,shared.pathId)).toBeNull();
    expect((await owner.query('SELECT count(*)::int AS n FROM path_revision WHERE path_id=$1',[shared.pathId])).rows[0].n).toBeGreaterThan(0);
    expect((await myPaths(pool,alice)).some(path=>path.pathId===shared.pathId)).toBe(false);
  });
});
