import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest} from './editorial-helpers';
import {getLesson,saveLesson,searchStudio,studioQuery} from '@/server/authoring/service';
import {decidePath,getAdminPath,publicPath,savePath,searchWorkshop,workshopQuery} from '@/server/paths/service';
import {createParentPath,myPath,shareParentPath} from '@/server/paths/parent';
import {saveResource} from '@/server/library/service';
import {addToPlan,myPlan} from '@/server/plans/service';
import {submitContribution} from '@/server/contributions/service';
// Migration 0047: administrators see and change everything parents make; moderators keep the earlier limits.
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const tag=randomUUID().slice(0,8),admin=`apw-admin-${randomUUID()}`,parent=`apw-parent-${randomUUID()}`,moderator=`apw-mod-${randomUUID()}`,subject=`apw-${tag}`;
const users=[admin,parent,moderator],lessonIds:string[]=[],published:string[]=[];let topic:string;
const doc=(revisionIds:string[],extra={})=>({title:`Garden walk ${tag}`,description:'',subjectId:subject,ageMin:4,ageMax:8,goal:'',prerequisites:[],tags:['garden'],revisionIds,...extra});
// A parent's own lesson: draft, sent to review, or published by Entrello.
async function parentLesson(title:string,state:'draft'|'pending'|'published'){
  const lesson=(await withContentActor(pool,parent,async client=>(await client.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,true) RETURNING id',[parent,topic])).rows[0].id)) as string;lessonIds.push(lesson);
  const revision=(await withContentActor(pool,parent,async client=>(await client.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,description,tags,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,'Look closely at seeds',$4,3,13,$3,'Explore together') RETURNING id",[lesson,title,JSON.stringify(['Notice plants']),JSON.stringify(['seeds'])])).rows[0].id)) as string;
  const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revision,parent);await client.query('COMMIT');}finally{client.release();}
  if(state!=='draft')await submitContribution(pool,parent,revision,{editVersion:0,ownWork:true,rightsTransfer:true});
  if(state==='published')await withContentActor(pool,admin,c=>approveForTest(c,revision));
  return revision;
}
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',[id,id===parent?'Sam Parent':id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'garden','Garden') RETURNING id",[subject])).rows[0].id;
  for(let i=0;i<2;i++){const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;lessonIds.push(lesson);
    const revision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,3,13,$3,'Explore together') RETURNING id",[lesson,`Garden lesson ${i}`,JSON.stringify(['Notice plants'])])).rows[0].id;
    const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revision,admin);await client.query('COMMIT');}finally{client.release();}
    await withContentActor(pool,admin,client=>approveForTest(client,revision));published.push(revision);await saveResource(pool,parent,'lesson',revision);}
});
afterAll(async()=>{
  await owner.query('DELETE FROM curriculum WHERE parent_id=ANY($1)',[users]);
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=ANY($1))",[users]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query('DELETE FROM learning_path WHERE owner_id=ANY($1)',[users]);await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});

describe('admins and what parents make',()=>{
  it('lists every parent lesson in Lesson Studio and lets an admin edit each one',async()=>{
    const draft=await parentLesson(`Seed draft ${tag}`,'draft'),pending=await parentLesson(`Seed review ${tag}`,'pending'),live=await parentLesson(`Seed live ${tag}`,'published');
    const found=await searchStudio(pool,admin,studioQuery({made:'parent',q:tag}));
    expect(found.items.map(item=>[item.title,item.state]).sort()).toEqual([[`Seed draft ${tag}`,'draft'],[`Seed live ${tag}`,'published'],[`Seed review ${tag}`,'review']]);
    // A lesson in review is edited after it goes back to draft, as for Entrello's own lessons.
    const inReview=await getLesson(pool,admin,pending);await expect(saveLesson(pool,admin,pending,inReview.document,inReview.editVersion)).rejects.toThrow(/waiting for review/);
    for(const id of [draft,live]){const lesson=await getLesson(pool,admin,id);await saveLesson(pool,admin,id,{...lesson.document,title:`${lesson.document.title} (edited)`},lesson.editVersion);
      expect((await getLesson(pool,admin,id)).document.title).toMatch(/\(edited\)$/);}
    // Moderators still cannot open a parent's unsubmitted draft.
    await expect(getLesson(pool,moderator,draft)).rejects.toMatchObject({status:404});
  });
  it('lists parent paths in the workshop and lets an admin edit private and shared ones in place',async()=>{
    const own=await createParentPath(pool,parent,doc(published.slice(0,1),{title:`Private walk ${tag}`}));
    const shared=await createParentPath(pool,parent,doc(published,{title:`Shared walk ${tag}`}));
    await shareParentPath(pool,parent,shared.pathId,(await myPath(pool,parent,shared.pathId))!.editVersion);
    await addToPlan(pool,parent,{kind:'path',revisionId:own.revisionId});

    const found=await searchWorkshop(pool,admin,workshopQuery({q:tag,made:'parent'}));
    expect(found.items.map(item=>[item.title,item.state,item.byParent,item.parentName]).sort()).toEqual([[`Private walk ${tag}`,'draft',true,'Sam Parent'],[`Shared walk ${tag}`,'published',true,'Sam Parent']]);
    expect((await searchWorkshop(pool,admin,workshopQuery({q:tag,made:'entrello'}))).items).toEqual([]);
    expect((await searchWorkshop(pool,moderator,workshopQuery({q:tag}))).items).toEqual([]);

    // A private path: the admin's edit shows in the parent's My paths and plan.
    const view=await getAdminPath(pool,admin,own.revisionId);expect(view).toMatchObject({byParent:true,live:true,shared:false,parentName:'Sam Parent'});
    await savePath(pool,admin,own.revisionId,{...view.document,title:`Private walk, tidied ${tag}`,revisionIds:published},view.editVersion,[]);
    expect((await myPath(pool,parent,own.pathId))?.document).toMatchObject({title:`Private walk, tidied ${tag}`,revisionIds:published});
    expect((await myPlan(pool,parent)).entries[0].assignments.map(item=>item.revisionId)).toEqual(published);
    expect((await getAdminPath(pool,admin,own.revisionId)).changes[0].fields).toEqual(['title','lessons']);

    // A shared path changes for everyone at once; an admin can stop sharing it but not share it again.
    const next=await getAdminPath(pool,admin,shared.revisionId);
    await savePath(pool,admin,shared.revisionId,{...next.document,title:`Shared walk, tidied ${tag}`},next.editVersion,[]);
    expect((await publicPath(pool,shared.pathId))?.title).toBe(`Shared walk, tidied ${tag}`);
    await expect(savePath(pool,admin,shared.revisionId,{...next.document,tags:[]},next.editVersion+1,[])).rejects.toMatchObject({status:409});
    await decidePath(pool,admin,shared.revisionId,{action:'unpublish'});expect(await publicPath(pool,shared.pathId)).toBeNull();
    await expect(decidePath(pool,admin,shared.revisionId,{action:'publish'})).rejects.toBeDefined();
    // Moderators still cannot open a parent's private path.
    await expect(getAdminPath(pool,moderator,own.revisionId)).rejects.toMatchObject({status:404});
  });
});
