import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,deleteAsset} from '@/server/media/service';
import {withContentActor} from '@/server/db/content-context';
import {readAiConfig} from '@/config/ai';
import {createFakeProvider} from '@/server/ai/fake';
import {runQueuedRequests} from '@/server/ai/worker';
import {COVER_RULE,SAFETY_PROMPT} from '@/server/ai/prompts';
import {createCoverRequest,createGenerationRequest,getGenerationRequest,pilotOverview,setPromptTemplate} from '@/server/ai/service';
import {decidePath,duplicatePath,generatePlannedLesson,getAdminPath,getPlannedLesson,pathCoverKey,publishPath,publishWaitingPaths,savePath,setPathCover,stopWaitingPath} from '@/server/paths/service';
import {approveForTest} from './editorial-helpers';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const admin=`ai-paths-admin-${randomUUID()}`,parent=`ai-paths-parent-${randomUUID()}`,subject=`ai-paths-${randomUUID().slice(0,8)}`;
const config=readAiConfig({APP_ENV:'development',AI_PROVIDER:'fake',AI_PILOT_ENABLED:'true',AI_PILOT_MONTHLY_BUDGET_USD:'1000',AI_REQUEST_MAX_USD:'50'});
const ctx=()=>({pool,store,provider:createFakeProvider(),config});
let topicId:string;
const pathRequest=(goal='From spotting circles to building with shapes',lessonCount:number|null=4)=>createGenerationRequest(pool,admin,config,{kind:'path',topicId,ageMin:5,ageMax:8,...(lessonCount===null?{}:{lessonCount}),goal});
const trace=(id:string)=>getGenerationRequest(pool,admin,id);

beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,$2,'Shapes') RETURNING id",[subject,randomUUID()])).rows[0].id;
});
afterAll(async()=>{
  await owner.query('UPDATE ai_pilot_control SET path_template=NULL');
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=$1)",[admin]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=$1)",[admin]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query('DELETE FROM learning_path WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM generation_request WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM lesson WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await owner.query('DELETE FROM subject WHERE id=$1',[subject]);
  await pool.end();await owner.end();store.close();
});

describe('AI-first learning paths',()=>{
  it('plans the lessons in one call and saves a private draft path holding them as planned lessons',async()=>{
    await setPromptTemplate(pool,admin,'Plan {lessonCount} lessons on {topic} for ages {ageMin}–{ageMax}. Keep it cosy.\n{prompt}','path');
    const {id}=await pathRequest();
    expect(await runQueuedRequests(ctx(),1)).toBe(1);
    const {request:done,attempts}=await trace(id);
    expect(done.kind).toBe('path');expect(done.status).toBe('ready_for_review');expect(done.outcome).toMatch(/4 planned lessons/);
    expect(attempts.map(a=>a.stage)).toEqual(['input_moderation','path_outline','outline_moderation','cover_image','image_moderation']);
    const outline=attempts[1];
    expect(outline.system_prompt).toContain(SAFETY_PROMPT);expect(outline.user_prompt).toContain('Plan 4 lessons on Shapes for ages 5–8. Keep it cosy.');expect(outline.user_prompt).toContain('From spotting circles');expect(outline.user_prompt).toContain('Return exactly 4 lessons');
    const path=await getAdminPath(pool,admin,done.path_revision_id);
    expect(path).toMatchObject({status:'draft',visibility:'private',document:{subjectId:subject,ageMin:5,ageMax:8,revisionIds:[]}});
    expect(path.document.title).toBe(done.checkpoint.outline.path.title);expect(path.document.goal).toBeTruthy();expect(path.document.prerequisites.length).toBeGreaterThan(0);expect(path.aiPlanned).toBe(true);expect(path.document.tags?.length).toBeGreaterThan(0);
    expect(path.planned).toHaveLength(4);expect(path.planned.every(item=>item.topicId===topicId&&item.title&&item.description&&!item.requestId)).toBe(true);
    // The planner chooses each lesson's type and studio choices; the last lesson is a recap quiz.
    expect(outline.system_prompt).toContain('the last lesson is a quiz');
    expect(path.planned.map(item=>item.activityStyle)).toEqual(['explain-practise','explain','hands-on','quiz']);
    // It also plans the pages: page 2 activities prefer hands-on, then a quiz; explain lessons and the recap quiz have one page.
    expect(path.planned.map(item=>[item.pageCount,item.pageTwoActivity])).toEqual([[2,'hands-on'],[1,null],[2,'quiz'],[1,null]]);
    expect(path.planned[0].pageOne.split('\n')).toHaveLength(6);expect(path.planned[0].pageOne.split('\n')[0]).toMatch(/^What is /);expect(path.planned[0].pageOne).not.toMatch(/Key words/);expect(path.planned[0].pageTwoIdea).toMatch(/^Build a small model/);
    expect(outline.system_prompt).toContain('For page 2, prefer hands-on');
    expect(path.planned[2]).toMatchObject({orientation:'landscape',paperSize:'A4'});expect(path.planned[3]).toMatchObject({difficulty:'developing',description:expect.stringMatching(/recap/)});
    expect(done.checkpoint.outline.notes).toEqual([]);
    // Each lesson is planned to teach one idea in 6–8 sections.
    expect(outline.system_prompt).toContain('one main idea in 6–8 sections');
    // The cover is drawn last, from the cover prompt and the plan, with no words in it, and set on the path.
    const cover=attempts[3];
    expect(path.cover.assetId).toBe(done.checkpoint.coverAssetId);expect(cover.user_prompt).toContain(path.document.title);expect(cover.user_prompt).toContain(COVER_RULE);expect(cover.parameters.size).toBe('1536x1024');expect(cover.asset_id).toBe(path.cover.assetId);
    const overview=await pilotOverview(pool,admin,config);
    expect(overview.requests.find(item=>item.id===id)).toMatchObject({kind:'path',title:path.document.title});expect(overview.prompts.path).toContain('Keep it cosy');
  });

  it('keeps a path whose cover could not be drawn, and says so',async()=>{
    const {id}=await pathRequest('Shapes fake:cover-error',2);await runQueuedRequests(ctx(),1);
    const {request}=await trace(id);
    expect(request.status).toBe('ready_for_review');expect(request.outcome).toMatch(/cover could not be drawn/);
    expect((await getAdminPath(pool,admin,request.path_revision_id)).cover.assetId).toBeNull();
  });

  it('makes a new cover on request, lets an admin remove or reuse one, and keeps covers private to readers of the path',async()=>{
    const {id}=await pathRequest('Shapes on a walk',2);await runQueuedRequests(ctx(),1);
    const revisionId=(await trace(id)).request.path_revision_id as string,first=(await getAdminPath(pool,admin,revisionId)).cover.assetId!;
    await expect(createCoverRequest(pool,parent,config,revisionId,{})).rejects.toMatchObject({status:403});
    const {id:coverId}=await createCoverRequest(pool,admin,config,revisionId,{notes:'A sunny park'});
    await expect(createCoverRequest(pool,admin,config,revisionId,{})).rejects.toMatchObject({status:409});
    expect(await runQueuedRequests(ctx(),1)).toBe(1);
    const {request,attempts}=await trace(coverId);
    expect(request).toMatchObject({kind:'path_cover',status:'ready_for_review',path_revision_id:revisionId});
    expect(attempts.map(a=>a.stage)).toEqual(['input_moderation','cover_image','image_moderation']);expect(attempts[1].user_prompt).toContain('A sunny park');
    const path=await getAdminPath(pool,admin,revisionId);
    expect(path.cover.assetId).not.toBe(first);expect(path.cover.request).toMatchObject({id:coverId,status:'ready_for_review'});
    // A draft's cover is only for those who may read the draft.
    expect(await pathCoverKey(pool,admin,revisionId,'preview')).toMatch(/preview/);
    await expect(pathCoverKey(pool,parent,revisionId,'preview')).rejects.toMatchObject({status:404});
    await expect(pathCoverKey(pool,null,revisionId,'original')).rejects.toMatchObject({status:404});
    // A cover in use stays in the media library; removing it from the path keeps the picture.
    await expect(deleteAsset(pool,admin,path.cover.assetId!)).rejects.toMatchObject({status:409});
    await setPathCover(pool,admin,revisionId,null);expect((await getAdminPath(pool,admin,revisionId)).cover.assetId).toBeNull();
    await setPathCover(pool,admin,revisionId,first);
    // The cover does not change the editor's version, so an editor open on the path can still save.
    expect((await getAdminPath(pool,admin,revisionId)).editVersion).toBe(0);
    await expect(setPathCover(pool,parent,revisionId,null)).rejects.toMatchObject({status:403});
    const copy=await duplicatePath(pool,admin,revisionId);expect((await getAdminPath(pool,admin,copy.revisionId)).cover.assetId).toBe(first);
  });

  it('generates a planned lesson with the lesson flow; publishing adds published lessons and stops on the rest',async()=>{
    const {id}=await pathRequest('Shapes in the kitchen',3);await runQueuedRequests(ctx(),1);
    const revisionId=(await trace(id)).request.path_revision_id as string;
    let path=await getAdminPath(pool,admin,revisionId);const [first]=path.planned;
    const start=await getPlannedLesson(pool,admin,first.id);
    expect(start).toMatchObject({title:first.title,number:1,total:3,earlier:[],topic:'Shapes',subjectId:subject,ageMin:5,ageMax:8,pathRevisionId:revisionId});
    await expect(getPlannedLesson(pool,parent,first.id)).rejects.toMatchObject({status:403});
    // Generate lesson on the path page sends the planned lesson's own choices; it cannot be started twice.
    await expect(generatePlannedLesson(pool,parent,config,first.id)).rejects.toMatchObject({status:403});
    const lesson=await generatePlannedLesson(pool,admin,config,first.id);
    const queued=(await trace(lesson.id)).request.input;
    expect(queued).toMatchObject({topicId,ageMin:5,ageMax:8,activityStyle:'explain-practise',difficulty:'introductory',paperSize:'A4',orientation:'portrait',pageCount:2,pageOne:first.pageOne,pageTwo:{activity:'hands-on',idea:first.pageTwoIdea},imageStyle:'cartoon',textAmount:'more',sections:'auto',requestFirst:true});
    expect(queued.pageTwoBrief).toContain(`Activity: Hands-on: ${first.pageTwoIdea}`);expect(queued.pageTwoBrief).not.toMatch(/lesson 1 of|learning path/i);
    expect(queued.plannedLessonId).toBeUndefined();expect(queued.goal).toContain(first.description);expect(queued.goal).not.toMatch(/lesson 1 of|learning path/i);
    await expect(generatePlannedLesson(pool,admin,config,first.id)).rejects.toMatchObject({status:409,message:'This lesson is already being created.'});
    path=await getAdminPath(pool,admin,revisionId);expect(path.planned[0]).toMatchObject({requestId:lesson.id,requestStatus:'queued',draftRevisionId:null});
    await runQueuedRequests(ctx(),1);
    path=await getAdminPath(pool,admin,revisionId);
    const {request:made,attempts:steps}=await trace(lesson.id),draft=made.revision_id;
    // Page 1 is the poster with what it covers; page 2 is drawn from the page 2 template.
    const drawn=steps.filter(step=>step.stage==='page_image');expect(drawn.map(step=>step.page_number)).toEqual([1,2]);
    // Each opens with the creator's request for that page; the planned description follows as background.
    expect(drawn[0].user_prompt).toContain(`<<REQUEST>>\n${first.pageOne}\n<<END REQUEST>>`);expect(drawn[0].user_prompt.indexOf(first.pageOne)).toBeLessThan(drawn[0].user_prompt.indexOf(first.description));
    expect(drawn[1].user_prompt).toContain(`<<REQUEST>>\nHands-on: ${first.pageTwoIdea.replace(/\.+$/,'')}\n<<END REQUEST>>`);expect(drawn[1].user_prompt).toContain('one activity that practises what page 1 teaches');expect(drawn[1].user_prompt).toContain(`Page 1 of this lesson covers:\n${first.pageOne}`);
    expect(path.planned[0]).toMatchObject({requestStatus:'ready_for_review',draftRevisionId:draft,publishedRevisionId:null});
    await expect(generatePlannedLesson(pool,admin,config,first.id)).rejects.toMatchObject({status:409,message:expect.stringMatching(/already has a draft/)});

    // Publishing needs no checklist, but stops on lessons not generated yet, then on drafts not published yet.
    const rest=path.planned.slice(1);
    await expect(decidePath(pool,admin,revisionId,{action:'publish'})).rejects.toMatchObject({status:409,message:`Generate every lesson first, or remove the ones you don't need. Not generated yet: “${rest[0].title}”, “${rest[1].title}”.`});
    const saved=await savePath(pool,admin,revisionId,path.document,path.editVersion,[{id:first.id,title:first.title,description:first.description},{id:rest[1].id,title:'Shapes we can build',description:rest[1].description,activityStyle:'explain',difficulty:'challenging',paperSize:'A3',orientation:'landscape',pageCount:2,pageOne:'Cubes\nCones',pageTwoActivity:'measure',pageTwoIdea:'Measure a box'},{title:'A shape treasure hunt',description:'Find shapes around the house.'}]);
    // Saving two pages on an explain lesson switches it to explain and practise.
    expect(saved.planned[1]).toMatchObject({activityStyle:'explain-practise',difficulty:'challenging',paperSize:'A3',orientation:'landscape',pageCount:2,pageOne:'Cubes\nCones',pageTwoActivity:'measure',pageTwoIdea:'Measure a box'});
    expect(saved.planned[2]).toMatchObject({activityStyle:'explain-practise',difficulty:'introductory',pageCount:1,pageTwoActivity:null});
    await expect(savePath(pool,admin,revisionId,path.document,saved.editVersion,[{title:'Odd',description:'',colour:'red'}])).rejects.toMatchObject({message:'Check the planned lessons.'});
    expect(saved.planned.map(item=>item.title)).toEqual([first.title,'Shapes we can build','A shape treasure hunt']);
    expect(saved.planned[1].id).toBe(rest[1].id);expect(saved.planned[2].topicId).toBe(topicId);expect(saved.planned[0].requestId).toBe(lesson.id);
    expect((await getPlannedLesson(pool,admin,saved.planned[1].id))).toMatchObject({number:2,total:3,earlier:[first.title],activityStyle:'explain-practise',paperSize:'A3',pageCount:2,pageTwoActivity:'measure'});
    path=await getAdminPath(pool,admin,revisionId);
    await savePath(pool,admin,revisionId,path.document,path.editVersion,[{id:first.id,title:first.title,description:first.description}]);
    await expect(decidePath(pool,admin,revisionId,{action:'publish'})).rejects.toMatchObject({status:409,message:`Review and publish this lesson first: “${first.title}”.`});

    // Once its lesson is published, publishing the path adds it in place of the planned lesson.
    await withContentActor(pool,admin,client=>approveForTest(client,draft));
    path=await getAdminPath(pool,admin,revisionId);expect(path.planned[0].publishedRevisionId).toBe(draft);
    await decidePath(pool,admin,revisionId,{action:'publish'});
    path=await getAdminPath(pool,admin,revisionId);
    expect(path).toMatchObject({status:'approved',visibility:'public',planned:[],document:{revisionIds:[draft]}});
    expect(path.events[0]).toMatchObject({action:'publish'});
    // A published path's cover is public and changes in place, noted with the other changes.
    const cover=path.cover.assetId!;expect(await pathCoverKey(pool,null,revisionId,'preview')).toMatch(/preview/);
    await setPathCover(pool,admin,revisionId,null);path=await getAdminPath(pool,admin,revisionId);
    expect(path.cover.assetId).toBeNull();expect(path.changes?.[0]?.fields).toEqual(['cover image']);
    await setPathCover(pool,admin,revisionId,cover);
    await decidePath(pool,admin,revisionId,{action:'unpublish'});
    expect((await getAdminPath(pool,admin,revisionId))).toMatchObject({status:'approved',visibility:'private'});
  });

  it('sends generated lessons to review on Publish, then publishes the path once they are all approved',async()=>{
    const {id}=await pathRequest('Shapes on the playground',2);await runQueuedRequests(ctx(),1);
    const revisionId=(await trace(id)).request.path_revision_id as string;
    let path=await getAdminPath(pool,admin,revisionId);const [one,two]=path.planned;
    await generatePlannedLesson(pool,admin,config,one.id);
    await expect(publishPath(pool,admin,revisionId)).rejects.toMatchObject({status:409,message:expect.stringMatching(/Not generated yet: “.+”\.$/)});
    await generatePlannedLesson(pool,admin,config,two.id);await runQueuedRequests(ctx(),2);
    path=await getAdminPath(pool,admin,revisionId);const drafts=path.planned.map(item=>item.draftRevisionId as string);
    // A rejected lesson stops Publish until it is generated again or removed.
    await withContentActor(pool,admin,async client=>{await client.query("SELECT set_config('rootnest.editorial',$1,true)",[JSON.stringify({action:'submit'})]);await client.query("UPDATE lesson_revision SET status='pending' WHERE id=$1",[drafts[1]]);
      await client.query("SELECT set_config('rootnest.editorial',$1,true)",[JSON.stringify({action:'reject',reason:'Not right for this path.'})]);await client.query("UPDATE lesson_revision SET status='rejected' WHERE id=$1",[drafts[1]]);});
    await expect(publishPath(pool,admin,revisionId)).rejects.toMatchObject({status:409,message:`A reviewer rejected “${two.title}”. Generate it again, or remove it.`});
    expect((await withContentActor(pool,admin,client=>client.query('SELECT status FROM lesson_revision WHERE id=$1',[drafts[0]]))).rows[0].status).toBe('draft');
    await generatePlannedLesson(pool,admin,config,two.id);await runQueuedRequests(ctx(),1);
    path=await getAdminPath(pool,admin,revisionId);drafts[1]=path.planned[1].draftRevisionId as string;
    expect(path.planned.map(item=>item.draftStatus)).toEqual(['draft','draft']);

    // Publish submits both drafts and waits.
    expect(await publishPath(pool,admin,revisionId)).toEqual({waiting:true,total:2,approved:0});
    path=await getAdminPath(pool,admin,revisionId);
    expect(path.planned.map(item=>item.draftStatus)).toEqual(['pending','pending']);expect(path.publishRequest).toMatchObject({problem:''});expect(path.status).toBe('draft');
    // Approving one lesson, even privately, is not enough; the last approval publishes everything.
    await withContentActor(pool,admin,client=>approveForTest(client,drafts[0],'private'));await publishWaitingPaths(pool,admin);
    path=await getAdminPath(pool,admin,revisionId);expect(path).toMatchObject({status:'draft',planned:[{approvedRevisionId:drafts[0],publishedRevisionId:null},{approvedRevisionId:null}]});
    await withContentActor(pool,admin,client=>approveForTest(client,drafts[1],'private'));await publishWaitingPaths(pool,admin);
    path=await getAdminPath(pool,admin,revisionId);
    expect(path).toMatchObject({status:'approved',visibility:'public',planned:[],publishRequest:null,document:{revisionIds:drafts}});
    expect((await withContentActor(pool,admin,client=>client.query('SELECT visibility FROM lesson_revision WHERE id=ANY($1::uuid[])',[drafts]))).rows.map(row=>row.visibility)).toEqual(['public','public']);
  });

  it('stops waiting on request and keeps the lessons in review',async()=>{
    const {id}=await pathRequest('Shapes at the shops',1);await runQueuedRequests(ctx(),1);
    const revisionId=(await trace(id)).request.path_revision_id as string;let path=await getAdminPath(pool,admin,revisionId);
    await generatePlannedLesson(pool,admin,config,path.planned[0].id);await runQueuedRequests(ctx(),1);
    expect(await publishPath(pool,admin,revisionId)).toMatchObject({waiting:true,total:1});
    await expect(stopWaitingPath(pool,parent,revisionId)).rejects.toMatchObject({status:403});
    await stopWaitingPath(pool,admin,revisionId);path=await getAdminPath(pool,admin,revisionId);
    expect(path.publishRequest).toBeNull();expect(path.planned[0].draftStatus).toBe('pending');
    // Without a request, an approval leaves the path a draft.
    await withContentActor(pool,admin,client=>approveForTest(client,path.planned[0].draftRevisionId!));await publishWaitingPaths(pool,admin);
    expect((await getAdminPath(pool,admin,revisionId)).status).toBe('draft');
  });

  it('lets the AI choose the number of lessons, needs at least one lesson, and keeps planned lessons admin-only',async()=>{
    const {id}=await pathRequest('Shapes in the garden',null);await runQueuedRequests(ctx(),1);
    const {request:done,attempts}=await trace(id);
    expect(done.input.lessonCount).toBeUndefined();expect(attempts[1].user_prompt).toContain('Return 1 to 10 lessons, as many as the topic needs');expect(attempts[1].user_prompt).toContain('you choose, from 1 to 10');
    expect(done.checkpoint.outline.notes).toEqual([]);
    const revisionId=(await trace(id)).request.path_revision_id as string,path=await getAdminPath(pool,admin,revisionId);
    await expect(savePath(pool,admin,revisionId,path.document,path.editVersion,[])).rejects.toMatchObject({message:'Choose 1–30 different lessons.'});
    await expect(savePath(pool,admin,revisionId,path.document,path.editVersion,[{title:'',description:''}])).rejects.toMatchObject({message:expect.stringMatching(/title/)});
    expect((await withContentActor(pool,parent,client=>client.query('SELECT id FROM path_planned_lesson'))).rowCount).toBe(0);
    await expect(createGenerationRequest(pool,admin,config,{topicId,ageMin:5,ageMax:8,goal:'',activityStyle:'explain',notes:'',plannedLessonId:randomUUID()})).rejects.toMatchObject({status:404});
  });

  it('checks the request, blocks unsafe or refused plans, and validates the template',async()=>{
    await expect(pathRequest('Fine',11)).rejects.toMatchObject({message:'Choose 1–10 lessons.'});
    await expect(pathRequest('Write to me at someone@example.com',4)).rejects.toMatchObject({message:expect.stringMatching(/email address/)});
    await expect(setPromptTemplate(pool,admin,'Plan lessons about {topic}','path')).rejects.toMatchObject({message:expect.stringMatching(/\{prompt\}/)});
    await expect(setPromptTemplate(pool,admin,'Plan {pageCount} lessons {prompt}','path')).rejects.toMatchObject({message:expect.stringMatching(/unknown field/)});
    const unsafe=await pathRequest('Shapes fake:unsafe',3),refused=await pathRequest('Shapes fake:refuse',3);
    await runQueuedRequests(ctx(),2);
    const [a,b]=await Promise.all([trace(unsafe.id),trace(refused.id)]);
    expect(a.request.status).toBe('blocked');expect(a.attempts.map(x=>x.stage)).toEqual(['input_moderation']);
    expect(b.request.status).toBe('blocked');expect(b.request.outcome).toMatch(/declined to plan this path/);expect(b.request.path_revision_id).toBeNull();
  });
});
