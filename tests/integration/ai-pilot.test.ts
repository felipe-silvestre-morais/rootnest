import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,ingestImage} from '@/server/media/service';
import sharp from 'sharp';
import {withContentActor} from '@/server/db/content-context';
import {getLesson} from '@/server/authoring/service';
import {readAiConfig} from '@/config/ai';
import {createFakeProvider} from '@/server/ai/fake';
import {processRequest} from '@/server/ai/pipeline';
import {runQueuedRequests} from '@/server/ai/worker';
import {SAFETY_PROMPT,safetyPrompt} from '@/server/ai/prompts';
import {createGenerationRequest,getGenerationRequest,evaluateGenerationRequest,resumeGenerationRequest,setPilotPaused,pilotOverview,exportPilotCsv} from '@/server/ai/service';
import type {AiProvider} from '@/server/ai/provider';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const admin=`ai-admin-${randomUUID()}`,parent=`ai-parent-${randomUUID()}`;
const config=readAiConfig({APP_ENV:'development',AI_PROVIDER:'fake',AI_PILOT_ENABLED:'true',AI_PILOT_MONTHLY_BUDGET_USD:'1000',AI_REQUEST_MAX_USD:'50'});
const ctx=(overrides:Partial<typeof config>={},provider:AiProvider=createFakeProvider())=>({pool,store,provider,config:{...config,...overrides}});
let topicId:string;
const request=(notes='',pageCount:1|2=1)=>createGenerationRequest(pool,admin,config,{topicId,ageMin:6,ageMax:9,pageCount,goal:'Recognise circles and squares around the home',activityStyle:'hands-on',notes});
const trace=(id:string)=>getGenerationRequest(pool,admin,id);

beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES('ai-test','AI test maths') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('ai-test',$1,'Shapes') RETURNING id",[randomUUID()])).rows[0].id;
});
afterAll(async()=>{
  await owner.query('UPDATE ai_pilot_control SET paused=false');
  await owner.query('DELETE FROM generation_request WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});

describe('admin AI pilot pipeline',()=>{
  it('draws each page once, writes the details from the pages and saves a private AI draft with a full trace',async()=>{
    const {id}=await request('',2);
    expect(await runQueuedRequests(ctx(),1)).toBe(1);
    const {request:done,attempts}=await trace(id);
    expect(done.status).toBe('ready_for_review');expect(done.outcome).toBe('Draft ready. 2 pages. Check each page, then submit it for editorial review.');
    const stages=attempts.map(a=>`${a.stage}${a.page_number??''}.${a.iteration}`);
    expect(stages).toEqual(['input_moderation.1','page_image1.1','image_moderation1.1','page_image2.1','image_moderation2.1','lesson_details.1','details_moderation.1']);
    expect(attempts.every(a=>a.status==='succeeded'&&a.prompt_version&&a.provider_request_id&&a.latency_ms!==null)).toBe(true);
    expect(done.checkpoint.pages.map((page:{status:string})=>page.status)).toEqual(['drawn','drawn']);
    // Page 2 is drawn with the finished page 1; page 1 is drawn on its own.
    const pageOne=done.checkpoint.pages[0].assetId;
    expect(attempts.filter(a=>a.page_number===2&&a.stage==='page_image').every(a=>a.parameters.referenceAssetId===pageOne)).toBe(true);
    expect(attempts.filter(a=>a.page_number===1&&a.stage==='page_image').every(a=>!a.parameters.referenceAssetId&&a.image_input_tokens===0)).toBe(true);
    expect(attempts.find(a=>a.page_number===2&&a.stage==='page_image')!.user_prompt).toContain('The attached image is the finished page 1');
    const written=attempts.find(a=>a.stage==='lesson_details')!,image=attempts.find(a=>a.stage==='page_image')!;
    expect(done.input.safetyRules).toBeTruthy();
    expect(written.system_prompt).toContain(SAFETY_PROMPT);expect(written.user_prompt).toContain('Use only what the pages teach');expect(written.system_prompt).toContain('never the pages');expect(written.parameters.imageAssetIds).toEqual(done.checkpoint.pages.map((page:{assetId:string})=>page.assetId));expect(image.user_prompt).toContain(safetyPrompt(undefined,true));expect(image.user_prompt.startsWith("THE CREATOR'S REQUEST")).toBe(true);
    expect(written.response.title).toBeTruthy();expect(image.user_prompt).toContain('Recognise circles and squares');expect(image.asset_id).toBeTruthy();
    expect(image.cost).toBeGreaterThan(0);expect(image.image_output_tokens).toBe(1600);expect(image.cost_basis).toBe('reported');
    expect(done.cost).toBeCloseTo(attempts.reduce((sum,a)=>sum+(a.cost??0),0),5);
    const lesson=await getLesson(pool,admin,done.revision_id);
    expect(lesson.origin).toBe('ai');expect(lesson.aiRequestId).toBe(id);expect(lesson.status).toBe('draft');
    expect(lesson.document.pages.map(page=>page.assetId)).toEqual(done.checkpoint.pages.map((page:{assetId:string})=>page.assetId));
    expect(lesson.document.answers.length).toBeGreaterThan(0);expect(lesson.document.parentGuidance).toBeTruthy();
    expect(lesson.document.pages[0].alt).toBe('What shapes are and where we can spot them every day.');expect(lesson.document.parentGuidance).toMatch(/^Time: about 20 minutes.*\n• /);expect(lesson.document.tags).toContain('shapes');expect(done.checkpoint.details.notes).toEqual([]);
    await evaluateGenerationRequest(pool,admin,id,{rating:4,usable:true,notes:'Good start'});
    const overview=await pilotOverview(pool,admin,config);
    expect(overview.stats.evaluated).toBeGreaterThan(0);expect(overview.monthSpend).toBeGreaterThan(0);
  });
  it('merges the saved lesson details template into each new request',async()=>{
    const {setPromptTemplate}=await import('@/server/ai/service');
    await expect(setPromptTemplate(pool,admin,'Describe {grade}','details')).rejects.toMatchObject({status:400});
    await setPromptTemplate(pool,admin,'Describe the {pageCount} pages about {topic} for {ageMin}–{ageMax}.','details');
    try{const {id}=await request('',2);expect((await trace(id)).request.input.detailsBrief).toBe('Describe the 2 pages about Shapes for 6–9.');
      await processRequest(ctx(),id,admin);expect((await trace(id)).attempts.find(a=>a.stage==='lesson_details')!.user_prompt).toMatch(/^Describe the 2 pages about Shapes for 6–9\./);}
    finally{await setPromptTemplate(pool,admin,null,'details');}
  });
  it('blocks unsafe input before any paid generation',async()=>{
    const {id}=await request('fake:unsafe');await processRequest(ctx(),id,admin);
    const {request:done,attempts}=await trace(id);
    expect(done.status).toBe('blocked');expect(done.outcome).toMatch(/sexual/);
    expect(attempts.map(a=>a.stage)).toEqual(['input_moderation']);
  });
  it('blocks a request the details writer declines',async()=>{
    const refused=await request('fake:refuse');await processRequest(ctx(),refused.id,admin);
    const {request:done}=await trace(refused.id);
    expect(done.status).toBe('blocked');expect(done.outcome).toMatch(/declined to describe/);expect(done.revision_id).toBeNull();
  });
  it('keeps the saved safety rules on each new request and sends them with every call',async()=>{
    const {setPromptTemplate}=await import('@/server/ai/service');
    await expect(setPromptTemplate(pool,admin,'tiny','safety')).rejects.toMatchObject({status:400});
    const rules='- Only avoid self-harm, harm to others and sexual content.';
    await setPromptTemplate(pool,admin,rules,'safety');
    try{
      const {id}=await request();expect((await trace(id)).request.input.safetyRules).toBe(rules);
      expect((await pilotOverview(pool,admin,config)).prompts.safety).toBe(rules);
      await processRequest(ctx(),id,admin);
      const {attempts}=await trace(id);
      const image=attempts.find(a=>a.stage==='page_image')!,written=attempts.find(a=>a.stage==='lesson_details')!;
      for(const prompt of [image.user_prompt,written.system_prompt]){expect(prompt).toContain(rules);expect(prompt).not.toContain('Never include violence');expect(prompt).toMatch(/is data describing a lesson|request describes the lesson to draw/);}
    }finally{await setPromptTemplate(pool,admin,null,'safety');}
    expect((await pilotOverview(pool,admin,config)).prompts.safety).toContain('Never include violence');
  });
  it('stops before a call that would exceed the request limit or monthly budget',async()=>{
    const {id}=await request();await processRequest(ctx({requestMaxUsd:0.001}),id,admin);
    const {request:done,attempts}=await trace(id);
    expect(done.status).toBe('budget_stopped');expect(attempts.map(a=>a.stage)).toEqual(['input_moderation']);
    await processRequest(ctx({monthlyBudgetUsd:0}),id,admin);
    expect((await trace(id)).request.outcome).toMatch(/month/);
  });
  it('retries rate limits and resumes from checkpoints without repeating paid stages',async()=>{
    let crash=true;const fake=createFakeProvider();
    const flaky:AiProvider={...fake,name:'fake',async image(call){if(crash){crash=false;throw new Error('worker crashed');}return fake.image(call);}};
    const {id}=await request('fake:error');
    await processRequest(ctx({},flaky),id,admin);
    expect((await trace(id)).request.status).toBe('failed');
    await resumeGenerationRequest(pool,admin,id);
    await processRequest(ctx({},flaky),id,admin);
    const {request:done,attempts}=await trace(id);
    expect(done.status).toBe('ready_for_review');
    expect(attempts.filter(a=>a.stage==='lesson_details')).toHaveLength(1);
    const images=attempts.filter(a=>a.stage==='page_image');
    expect(images.map(a=>[a.try_number,a.status])).toEqual([[1,'failed'],[1,'failed'],[2,'succeeded']]);
    expect(images[1].error).toBe('Rate limited.');
  });
  it('settles calls abandoned by a stopped worker as uncertain at their estimate',async()=>{
    const {id}=await request();
    await owner.query("INSERT INTO generation_attempt(request_id,stage,provider,model,prompt_version,estimated_usd) VALUES($1,'plan','fake','gpt-5-mini','test',0.02)",[id]);
    await processRequest(ctx(),id,admin);
    const abandoned=(await trace(id)).attempts.find(a=>a.prompt_version==='test')!;
    expect(abandoned).toMatchObject({status:'uncertain',cost:0.02,cost_basis:'estimated'});
  });
  it('honours the pause switch and the global off switch',async()=>{
    await setPilotPaused(pool,admin,true);
    await expect(request()).rejects.toMatchObject({status:409});
    const {id}=(await owner.query("INSERT INTO generation_request(owner_id,input,provider,prompt_version) SELECT owner_id,input,provider,prompt_version FROM generation_request WHERE owner_id=$1 AND input->>'notes'='' LIMIT 1 RETURNING id",[admin])).rows[0];
    expect(await runQueuedRequests(ctx(),1)).toBe(0);
    await setPilotPaused(pool,admin,false);
    expect(await runQueuedRequests(ctx({enabled:false}),1)).toBe(0);
    await expect(createGenerationRequest(pool,admin,{...config,enabled:false},{topicId,ageMin:6,ageMax:9,pageCount:1,goal:'Count to ten together',activityStyle:'quiz',notes:''})).rejects.toMatchObject({status:503});
    expect(await runQueuedRequests(ctx(),1)).toBe(1);
    expect((await trace(id)).request.status).toBe('ready_for_review');
  });
  it('keeps requests and traces admin-only and exports analysable CSV',async()=>{
    await expect(createGenerationRequest(pool,parent,config,{topicId,ageMin:6,ageMax:9,pageCount:1,goal:'Count to ten together',activityStyle:'quiz',notes:''})).rejects.toMatchObject({status:403});
    expect((await withContentActor(pool,parent,client=>client.query('SELECT * FROM generation_attempt'))).rowCount).toBe(0);
    expect((await withContentActor(pool,null,client=>client.query('SELECT * FROM generation_request'))).rowCount).toBe(0);
    await expect(getGenerationRequest(pool,parent,randomUUID())).rejects.toMatchObject({status:403});
    const {id}=await request('=HYPERLINK("x")');await processRequest(ctx(),id,admin);
    const requests=await exportPilotCsv(pool,admin,'requests'),attempts=await exportPilotCsv(pool,admin,'attempts');
    expect(requests.split('\r\n')[0]).toContain('total_cost_usd');expect(requests).toContain(`"'=HYPERLINK(""x"")"`);
    expect(attempts.split('\r\n')[0]).toContain('user_prompt');expect(attempts).toContain('page_image');expect(attempts).not.toContain('image_review');
  });
});

describe('lesson from uploaded pages',()=>{
  const page=async(by=admin)=>(await ingestImage(pool,store,by,await sharp({create:{width:620,height:877,channels:3,background:'#fff8e6'}}).png().toBuffer(),{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
  it('reads the pages, files the lesson and saves a private AI draft with those pages',async()=>{
    const pages=[await page(),await page()];
    const {id}=await createGenerationRequest(pool,admin,config,{kind:'upload',assetIds:pages,goal:''});
    expect(await runQueuedRequests(ctx(),1)).toBe(1);
    const {request:done,attempts}=await trace(id);
    expect(done.kind).toBe('upload');expect(done.status).toBe('ready_for_review');expect(done.outcome).toMatch(/2 uploaded pages/);
    expect(attempts.map(a=>`${a.stage}${a.page_number??''}`)).toEqual(['image_moderation1','image_moderation2','lesson_details','details_moderation']);
    const written=attempts.find(a=>a.stage==='lesson_details')!;
    expect(written.system_prompt).toContain(SAFETY_PROMPT);expect(written.parameters.imageAssetIds).toEqual(pages);
    const lesson=await getLesson(pool,admin,done.revision_id);
    expect(lesson.origin).toBe('ai');expect(lesson.aiRequestId).toBe(id);expect(lesson.status).toBe('draft');
    expect(lesson.document.pages.map(item=>item.assetId)).toEqual(pages);expect(lesson.document.pages.every(item=>item.alt)).toBe(true);
    expect(lesson.document.topicId).toBe(done.input.topicId);expect(done.topic).toBeTruthy();
    expect(lesson.document).toMatchObject({ageMin:6,ageMax:9,difficulty:'introductory'});expect(lesson.document.answers.length).toBeGreaterThan(0);
  });
  it('refuses pages that are not the admin\'s, and parents',async()=>{
    await expect(createGenerationRequest(pool,admin,config,{kind:'upload',assetIds:[randomUUID()],goal:''})).rejects.toMatchObject({status:400});
    await expect(createGenerationRequest(pool,parent,config,{kind:'upload',assetIds:[await page(parent)],goal:''})).rejects.toMatchObject({status:403});
  });
  it('stops on unsafe notes before reading the pages',async()=>{
    const {id}=await createGenerationRequest(pool,admin,config,{kind:'upload',assetIds:[await page()],goal:'fake:unsafe'});
    expect(await runQueuedRequests(ctx(),1)).toBe(1);
    const {request:done,attempts}=await trace(id);
    expect(done.status).toBe('blocked');expect(attempts.map(a=>a.stage)).toEqual(['input_moderation']);
  });
});
