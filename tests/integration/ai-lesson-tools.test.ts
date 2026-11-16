import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia} from '@/server/media/service';
import {getLesson} from '@/server/authoring/service';
import {submitForReview} from '@/server/editorial/service';
import {readAiConfig} from '@/config/ai';
import {createFakeProvider} from '@/server/ai/fake';
import {runQueuedRequests} from '@/server/ai/worker';
import {SAFETY_PROMPT} from '@/server/ai/prompts';
import {createGenerationRequest,getGenerationRequest} from '@/server/ai/service';
import {createDetailsRefresh,createPageEdit,lessonTools,resolveLessonTool} from '@/server/ai/lesson-tools';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'entrello-test'});
const admin=`tools-admin-${randomUUID()}`,parent=`tools-parent-${randomUUID()}`;
const config=readAiConfig({APP_ENV:'development',AI_PROVIDER:'fake',AI_PILOT_ENABLED:'true',AI_PILOT_MONTHLY_BUDGET_USD:'1000',AI_REQUEST_MAX_USD:'50'});
const ctx={pool,store,provider:createFakeProvider(),config};
const run=async()=>{while(await runQueuedRequests(ctx,5));};
let topicId:string;
// A two-page AI draft to work on.
async function draft(){
  const {id}=await createGenerationRequest(pool,admin,config,{topicId,ageMin:6,ageMax:9,pageCount:2,goal:'Count apples and pears',activityStyle:'hands-on',notes:''});
  await run();
  const revisionId=(await getGenerationRequest(pool,admin,id)).request.revision_id as string;
  return {revisionId,lesson:await getLesson(pool,admin,revisionId)};
}

beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES('tools-test','Tools test maths') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('tools-test',$1,'Counting fruit') RETURNING id",[randomUUID()])).rows[0].id;
});
afterAll(async()=>{
  await owner.query('DELETE FROM generation_request WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});

describe('redrawing a page',()=>{
  it('edits the current page from the change request, checks it and waits for the admin to choose',async()=>{
    const {revisionId,lesson}=await draft(),source=lesson.document.pages[0].assetId;
    const {id}=await createPageEdit(pool,admin,config,revisionId,1,{assetId:source,change:'Make the title bigger and add one more apple.'});
    // One redraw per page at a time.
    await expect(createPageEdit(pool,admin,config,revisionId,1,{assetId:source,change:'Something else'})).rejects.toMatchObject({status:409});
    expect((await lessonTools(pool,admin,revisionId))[0]).toMatchObject({id,kind:'page_edit',status:'queued',page:1,candidate:null});
    await run();
    const {request,attempts}=await getGenerationRequest(pool,admin,id);
    expect(request.status).toBe('ready_for_review');expect(request.revision_id).toBeNull();
    expect(attempts.map(a=>a.stage)).toEqual(['input_moderation','page_edit','image_moderation']);expect(request.outcome).toBe('New page 1 ready. Compare it in Lesson Studio and choose whether to use it.');expect(request.input.safetyRules).toBeTruthy();
    const edit=attempts.find(a=>a.stage==='page_edit')!;
    expect(edit.user_prompt).toContain(SAFETY_PROMPT);expect(edit.user_prompt).toContain('add one more apple');expect(edit.parameters.sourceAssetId).toBe(source);expect(edit.image_input_tokens).toBe(1600);expect(edit.cost).toBeGreaterThan(0);
    const [tool]=await lessonTools(pool,admin,revisionId);
    expect(tool.candidate?.id).toBeTruthy();expect(tool.candidate?.id).not.toBe(source);expect(tool.change).toContain('one more apple');
    // The lesson itself is unchanged until the admin uses the new page and saves.
    expect((await getLesson(pool,admin,revisionId)).document.pages[0].assetId).toBe(source);
    // A further redraw can start from the new page before it is saved; it sets the earlier result aside.
    const next=await createPageEdit(pool,admin,config,revisionId,1,{assetId:tool.candidate!.id,change:'Colour the pears green.'});
    await run();
    const tools=await lessonTools(pool,admin,revisionId);
    expect(tools.map(item=>item.id)).toEqual([next.id]);
    await resolveLessonTool(pool,admin,revisionId,{requestId:next.id,resolution:'used'});
    expect(await lessonTools(pool,admin,revisionId)).toEqual([]);
    await expect(resolveLessonTool(pool,admin,revisionId,{requestId:next.id,resolution:'dismissed'})).rejects.toMatchObject({status:409});
  });
  it('stops unsafe change requests and failed edits, and keeps them in view until dismissed',async()=>{
    const {revisionId,lesson}=await draft(),[one,two]=lesson.document.pages.map(page=>page.assetId);
    const unsafe=await createPageEdit(pool,admin,config,revisionId,1,{assetId:one,change:'fake:unsafe change'});
    const broken=await createPageEdit(pool,admin,config,revisionId,2,{assetId:two,change:'fake:edit-error redraw'});
    await run();
    expect((await getGenerationRequest(pool,admin,unsafe.id)).request.status).toBe('blocked');
    expect((await getGenerationRequest(pool,admin,broken.id)).request.status).toBe('failed');
    const tools=await lessonTools(pool,admin,revisionId);
    expect(tools.map(tool=>[tool.page,tool.candidate])).toEqual([[2,null],[1,null]]);
    await resolveLessonTool(pool,admin,revisionId,{requestId:broken.id,resolution:'dismissed'});
    expect((await lessonTools(pool,admin,revisionId)).map(tool=>tool.id)).toEqual([unsafe.id]);
  });
  it('is only for administrators, on drafts, with a change request and a page image they may use',async()=>{
    const {revisionId,lesson}=await draft(),source=lesson.document.pages[0].assetId;
    await expect(createPageEdit(pool,admin,config,revisionId,1,{assetId:source,change:'ok'})).rejects.toMatchObject({status:400});
    await expect(createPageEdit(pool,admin,config,revisionId,3,{assetId:source,change:'Bigger title'})).rejects.toMatchObject({status:400});
    await expect(createPageEdit(pool,admin,config,revisionId,1,{assetId:randomUUID(),change:'Bigger title'})).rejects.toMatchObject({status:400});
    await expect(createPageEdit(pool,parent,config,revisionId,1,{assetId:source,change:'Bigger title'})).rejects.toBeTruthy();
    await expect(lessonTools(pool,parent,revisionId)).rejects.toMatchObject({status:403});
    await expect(createPageEdit(pool,admin,{...config,enabled:false},revisionId,1,{assetId:source,change:'Bigger title'})).rejects.toMatchObject({status:503});
    await submitForReview(pool,admin,revisionId,lesson.editVersion);
    await expect(createPageEdit(pool,admin,config,revisionId,1,{assetId:source,change:'Bigger title'})).rejects.toMatchObject({status:409});
    await expect(createDetailsRefresh(pool,admin,config,revisionId,{assetIds:[source]})).rejects.toMatchObject({status:409});
  });
});

describe('refreshing lesson details',()=>{
  it('writes new details from the current pages and keeps the lesson\'s own choices',async()=>{
    const {revisionId,lesson}=await draft(),assetIds=lesson.document.pages.map(page=>page.assetId);
    const {id}=await createDetailsRefresh(pool,admin,config,revisionId,{assetIds,notes:'Keep the answers short.'});
    await run();
    const {request,attempts}=await getGenerationRequest(pool,admin,id);
    expect(request.status).toBe('ready_for_review');
    expect(attempts.map(a=>a.stage)).toEqual(['input_moderation','lesson_details','details_moderation']);
    const written=attempts.find(a=>a.stage==='lesson_details')!;
    expect(written.parameters.imageAssetIds).toEqual(assetIds);expect(written.user_prompt).toContain('Keep the answers short.');expect(written.user_prompt).toContain('Counting fruit');
    const [tool]=await lessonTools(pool,admin,revisionId);
    expect(tool.kind).toBe('details_refresh');expect(tool.details?.title).toContain('counting fruit');expect(tool.details?.alts).toHaveLength(2);expect(tool.details?.narration).toBeTruthy();
    expect(request.checkpoint.details.lesson).toMatchObject({topicId,ageMin:6,ageMax:9,activityType:'hands-on'});
    await expect(createDetailsRefresh(pool,admin,config,revisionId,{assetIds:[]})).rejects.toMatchObject({status:400});
  });
});
