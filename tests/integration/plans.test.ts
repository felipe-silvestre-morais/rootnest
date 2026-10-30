import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest} from './editorial-helpers';
import {createPath,decidePath,publicPath,adminPaths} from '@/server/paths/service';
import {adaptPath,createParentPath,deleteParentPath,myPath,myPaths,restoreParentRevision,saveParentPath,shareParentPath,stopSharingParentPath} from '@/server/paths/parent';
import {browsePaths} from '@/server/paths/service';
import {saveResource} from '@/server/library/service';
import {addToPlan,childPlan,createChild,deleteChild,listChildren,membership,moveEntry,removeEntry,createPlan,activatePlan} from '@/server/plans/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`plans-admin-${randomUUID()}`,alice=`plans-a-${randomUUID()}`,bob=`plans-b-${randomUUID()}`,moderator=`plans-m-${randomUUID()}`,carol=`plans-c-${randomUUID()}`,subject=`plans-${randomUUID().slice(0,8)}`;
const users=[admin,alice,bob,moderator,carol],lessonIds:string[]=[],revisions:string[]=[];let topic:string,curated:{pathId:string;revisionId:string},own:{pathId:string;revisionId:string},child:string;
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
  await owner.query('DELETE FROM child_profile WHERE parent_id=ANY($1)',[users]);
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  // Shared parent versions are published, so they are reset like the curated path before deletion.
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=$1 OR path_id IN (SELECT id FROM learning_path WHERE kind='parent' AND (owner_id=ANY($2) OR adapted_from_path_id=$1))",[curated.pathId,users]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query("DELETE FROM learning_path WHERE kind='parent' AND owner_id=ANY($1)",[users]);
  await owner.query('DELETE FROM learning_path WHERE id=$1',[curated.pathId]);await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});

describe('parent-created and adapted paths',()=>{
  it('creates, adapts and re-saves sealed private versions without touching the original',async()=>{
    await expect(createParentPath(pool,alice,doc([revisions[3]]))).rejects.toMatchObject({status:409});
    await expect(createParentPath(pool,bob,doc([revisions[0]]))).rejects.toMatchObject({status:409});
    own=await createParentPath(pool,alice,doc([revisions[0],revisions[2]]));
    const adapted=await adaptPath(pool,alice,curated.revisionId),copy=await myPath(pool,alice,adapted.pathId);
    expect(copy?.adaptedFrom).toBe('Curated shapes');expect(copy?.adaptedFromHref?.pathId).toBe(curated.pathId);expect(copy?.document.revisionIds).toEqual(revisions.slice(0,2));
    await expect(saveParentPath(pool,alice,adapted.pathId,doc([revisions[1]]),own.revisionId)).rejects.toMatchObject({status:409});
    const second=await saveParentPath(pool,alice,adapted.pathId,doc([revisions[1],revisions[0]],{title:'Our version'}),adapted.revisionId);
    expect((await publicPath(pool,curated.pathId))?.items.map(item=>item.revisionId)).toEqual(revisions.slice(0,2));
    const history=(await myPath(pool,alice,adapted.pathId))!.history;expect(history.map(row=>row.revisionNumber)).toEqual([2,1]);
    const restored=await restoreParentRevision(pool,alice,adapted.pathId,adapted.revisionId,second.revisionId);
    expect((await myPath(pool,alice,adapted.pathId))?.document).toMatchObject({title:'Curated shapes',revisionIds:revisions.slice(0,2)});expect(restored.leftOut).toBe(0);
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
    for(const actor of [bob,moderator,admin]){
      expect(await myPath(pool,actor,own.pathId)).toBeNull();
      expect(await rows(actor,'SELECT id FROM path_revision WHERE path_id=$1',[own.pathId])).toEqual([]);
      expect(await rows(actor,'UPDATE learning_path SET subject_id=subject_id WHERE id=$1 RETURNING id',[own.pathId])).toEqual([]);
    }
    expect((await adminPaths(pool,admin)).some(row=>row.path_id===own.pathId)).toBe(false);
  });
});

describe('child profiles and plans',()=>{
  it('keeps children private to their parent',async()=>{
    await expect(createChild(pool,alice,{nickname:'mia@example.com',age:6})).rejects.toMatchObject({status:400});
    await expect(createChild(pool,alice,{nickname:'Mia',age:2})).rejects.toMatchObject({status:400});
    child=(await createChild(pool,alice,{nickname:'Mia',age:6,colour:'peach'})).id;
    expect((await listChildren(pool,alice)).map(row=>row.nickname)).toEqual(['Mia']);
    for(const actor of [bob,moderator,admin]){
      expect(await listChildren(pool,actor)).toEqual([]);expect(await childPlan(pool,actor,child)).toBeNull();
      for(const table of ['child_profile','curriculum','curriculum_entry'])expect(await rows(actor,`SELECT * FROM ${table}`)).toEqual([]);
    }
    await expect(rows(bob,"INSERT INTO child_profile(parent_id,nickname,age) VALUES($1,'Forged',5)",[alice])).rejects.toBeDefined();
  });
  it('adds only available, checked lessons and paths, once, pinned to their revision',async()=>{
    await addToPlan(pool,alice,{childId:child,kind:'lesson',revisionId:revisions[0]});
    await expect(addToPlan(pool,alice,{childId:child,kind:'lesson',revisionId:revisions[0]})).rejects.toMatchObject({status:409});
    await expect(addToPlan(pool,alice,{childId:child,kind:'lesson',revisionId:revisions[3]})).rejects.toMatchObject({status:404});
    await addToPlan(pool,alice,{childId:child,kind:'path',revisionId:curated.revisionId});
    await addToPlan(pool,alice,{childId:child,kind:'path',revisionId:own.revisionId});
    const bobChild=(await createChild(pool,bob,{nickname:'Sam',age:9})).id;
    await expect(addToPlan(pool,bob,{childId:bobChild,kind:'path',revisionId:own.revisionId})).rejects.toBeDefined();
    await expect(addToPlan(pool,bob,{childId:child,kind:'lesson',revisionId:revisions[1]})).rejects.toMatchObject({status:404});
    const plan=(await childPlan(pool,alice,child))!;
    expect(plan.entries.map(entry=>entry.revisionId)).toEqual([revisions[0],curated.revisionId,own.revisionId]);
    expect(plan.entries[1].assignments.map(item=>item.revisionId)).toEqual(revisions.slice(0,2));expect(plan.entries[2].own).toBe(true);
    await expect(rows(alice,'INSERT INTO curriculum_entry(curriculum_id,position,lesson_id,lesson_revision_id,path_id,path_revision_id) VALUES($1,9,$2,$3,$4,$5)',[plan.plan.id,lessonIds[1],revisions[1],curated.pathId,curated.revisionId])).rejects.toMatchObject({code:'23514'});
    await expect(rows(alice,'UPDATE curriculum_entry SET lesson_revision_id=$2 WHERE id=$1',[plan.entries[0].id,revisions[1]])).rejects.toMatchObject({code:'23514'});

    const edited=await saveParentPath(pool,alice,own.pathId,doc([revisions[2]]),own.revisionId);
    expect((await childPlan(pool,alice,child))!.entries[2].revisionId).toBe(own.revisionId);
    await expect(deleteParentPath(pool,alice,own.pathId)).rejects.toMatchObject({status:409});
    expect(edited.revisionId).not.toBe(own.revisionId);
    expect((await membership(pool,alice,'lesson',lessonIds[0]))[0]).toMatchObject({id:child,inPlan:true});
    expect((await membership(pool,alice,'lesson',lessonIds[2]))[0].inPlan).toBe(false);
  });
  it('reorders, removes and undoes, and keeps retired lessons usable from the plan',async()=>{
    const before=(await childPlan(pool,alice,child))!.entries;
    await moveEntry(pool,alice,before[2].id,1);
    expect((await childPlan(pool,alice,child))!.entries.map(entry=>entry.id)).toEqual([before[2].id,before[0].id,before[1].id]);
    await expect(moveEntry(pool,bob,before[2].id,2)).rejects.toMatchObject({status:404});
    const removed=await removeEntry(pool,alice,before[0].id);expect((await childPlan(pool,alice,child))!.entries).toHaveLength(2);
    await addToPlan(pool,alice,{planId:removed.planId,kind:removed.kind,revisionId:removed.revisionId,position:removed.position});
    expect((await childPlan(pool,alice,child))!.entries.map(entry=>entry.revisionId)).toEqual([own.revisionId,revisions[0],curated.revisionId]);

    await withContentActor(pool,admin,async client=>{await client.query("SELECT set_config('rootnest.editorial',$1,true)",[JSON.stringify({action:'unpublish',reason:'Retired for test'})]);await client.query("UPDATE lesson_revision SET visibility='private' WHERE id=$1",[revisions[0]]);});
    const entry=(await childPlan(pool,alice,child))!.entries.find(item=>item.revisionId===revisions[0]);expect(entry?.state).toBe('retired');
    expect(await rows(alice,'SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).toHaveLength(1);
    expect(await rows(bob,'SELECT id FROM lesson_revision WHERE id=$1',[revisions[0]])).toEqual([]);
  });
  it('keeps one active plan and deletes child data with the child or the account',async()=>{
    const second=await createPlan(pool,alice,child,'Summer ideas');
    let plan=(await childPlan(pool,alice,child))!;expect(plan.plan.id).toBe(second.id);expect(plan.plans.filter(row=>row.active)).toHaveLength(1);
    await activatePlan(pool,alice,plan.plans.find(row=>row.id!==second.id)!.id);plan=(await childPlan(pool,alice,child))!;expect(plan.entries).toHaveLength(3);
    await deleteChild(pool,alice,child);
    expect((await owner.query('SELECT count(*)::int AS n FROM curriculum c WHERE c.child_id=$1',[child])).rows[0].n).toBe(0);
    expect((await owner.query('SELECT count(*)::int AS n FROM curriculum_entry WHERE path_revision_id=$1',[own.revisionId])).rows[0].n).toBe(0);

    const carolPath=await createParentPath(pool,carol,doc([revisions[1]])),carolChild=(await createChild(pool,carol,{nickname:'Ola',age:4})).id;
    await addToPlan(pool,carol,{childId:carolChild,kind:'path',revisionId:carolPath.revisionId});
    await owner.query('DELETE FROM auth_user WHERE id=$1',[carol]);
    expect((await owner.query('SELECT count(*)::int AS n FROM child_profile WHERE parent_id=$1',[carol])).rows[0].n).toBe(0);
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
    await expect(shareParentPath(pool,alice,untagged.pathId,untagged.revisionId)).rejects.toThrow(/at least one tag/);
    expect((await myPath(pool,alice,untagged.pathId))?.share.problems.join()).toMatch(/at least one tag/);
    const linked=await createParentPath(pool,alice,doc([revisions[2]],{title:'Sneaky tag',tags:['free stuff'],goal:''}));
    expect((await myPath(pool,alice,linked.pathId))?.share.problems).toEqual([]);
    await owner.query('ALTER TABLE path_revision DISABLE TRIGGER USER');try{await owner.query("UPDATE path_revision SET tags='[\"see https://example.test\"]' WHERE id=$1",[linked.revisionId]);}finally{await owner.query('ALTER TABLE path_revision ENABLE TRIGGER USER');}
    await expect(shareParentPath(pool,alice,linked.pathId,linked.revisionId)).rejects.toMatchObject({status:409});
    await deleteParentPath(pool,alice,untagged.pathId);await deleteParentPath(pool,alice,linked.pathId);
    await shareParentPath(pool,alice,shared.pathId,shared.revisionId);
    const view=await publicPath(pool,shared.pathId);expect(view?.byParent).toBe(true);expect(view?.items.map(item=>item.revisionId)).toEqual([revisions[2]]);
    expect((await browsePaths(pool,{from:'parents'})).some(path=>path.pathId===shared.pathId)).toBe(true);
    expect((await browsePaths(pool,{from:'rootnest'})).some(path=>path.pathId===shared.pathId)).toBe(false);
    const copy=await adaptPath(pool,bob,shared.revisionId);expect((await myPath(pool,bob,copy.pathId))?.adaptedFromParent).toBe(true);
    const sam=(await listChildren(pool,bob))[0].id;await addToPlan(pool,bob,{childId:sam,kind:'path',revisionId:shared.revisionId});
    await saveResource(pool,bob,'path',shared.revisionId);
  });
  it('keeps the last clean version shared and refuses links or contact details',async()=>{
    const next=await saveParentPath(pool,alice,shared.pathId,doc([revisions[2]],{title:'Shapes, more at www.example.com'}),shared.revisionId);
    expect(next.sharing).toBe('kept');expect((await publicPath(pool,shared.pathId))?.title).toBe('Shared shapes');
    await expect(shareParentPath(pool,alice,shared.pathId,next.revisionId)).rejects.toMatchObject({status:409});
    expect((await myPath(pool,alice,shared.pathId))?.share.problems.join(' ')).toMatch(/link/);
    const clean=await saveParentPath(pool,alice,shared.pathId,doc([revisions[2]],{title:'Shared shapes, second walk'}),next.revisionId);
    expect(clean.sharing).toBe('shared');expect((await publicPath(pool,shared.pathId))?.title).toBe('Shared shapes, second walk');
    shared={...shared,revisionId:clean.revisionId};
  });
  it('lets moderators stop sharing for good while families keep their copy',async()=>{
    await expect(rows(bob,'SELECT stop_sharing_path($1,$2)',[shared.pathId,'Not suitable'])).rejects.toMatchObject({code:'42501'});
    await rows(moderator,'SELECT stop_sharing_path($1,$2)',[shared.pathId,'Unsuitable sequence']);
    expect(await publicPath(pool,shared.pathId)).toBeNull();
    await expect(shareParentPath(pool,alice,shared.pathId,shared.revisionId)).rejects.toMatchObject({status:409});
    expect((await myPath(pool,alice,shared.pathId))?.share.blocked).toBe('Unsuitable sequence');
    const sam=(await listChildren(pool,bob))[0].id,entry=(await childPlan(pool,bob,sam))!.entries.find(item=>item.identityId===shared.pathId);
    expect(entry?.state).toBe('retired');expect(entry?.assignments).toHaveLength(1);
  });
  it('removes a once-shared path from My paths instead of erasing what families use',async()=>{
    await saveResource(pool,alice,'lesson',revisions[1]);
    const other=await createParentPath(pool,alice,doc([revisions[1]],{title:'Short walk'}));await shareParentPath(pool,alice,other.pathId,other.revisionId);
    await stopSharingParentPath(pool,alice,other.pathId);expect(await publicPath(pool,other.pathId)).toBeNull();
    await deleteParentPath(pool,alice,shared.pathId);expect(await myPath(pool,alice,shared.pathId)).toBeNull();
    expect((await owner.query('SELECT count(*)::int AS n FROM path_revision WHERE path_id=$1',[shared.pathId])).rows[0].n).toBeGreaterThan(0);
    expect((await myPaths(pool,alice)).some(path=>path.pathId===shared.pathId)).toBe(false);
  });
});
