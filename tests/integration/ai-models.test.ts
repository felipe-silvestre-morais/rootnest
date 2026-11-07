import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia} from '@/server/media/service';
import {readAiConfig} from '@/config/ai';
import {createFakeProvider} from '@/server/ai/fake';
import {runQueuedRequests} from '@/server/ai/worker';
import {aiConfigFor,createGenerationRequest,getGenerationRequest,requestAnalytics,setModelChoice} from '@/server/ai/service';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const admin=`ai-models-${randomUUID()}`;
const config=readAiConfig({APP_ENV:'development',AI_PROVIDER:'fake',AI_PILOT_ENABLED:'true',AI_PILOT_MONTHLY_BUDGET_USD:'1000',AI_REQUEST_MAX_USD:'50'});
const ctx={pool,store,provider:createFakeProvider(),config};
let topicId:string;
const lesson=()=>createGenerationRequest(pool,admin,config,{topicId,ageMin:6,ageMax:9,pageCount:1,goal:'Count spots on ladybirds',activityStyle:'hands-on',notes:''});

beforeAll(async()=>{
  await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[admin,`${admin}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES('ai-test','AI test maths') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('ai-test',$1,'Counting') RETURNING id",[randomUUID()])).rows[0].id;
});
afterAll(async()=>{
  await owner.query('UPDATE ai_pilot_control SET text_model=null,image_model=null,image_quality=null');
  await owner.query('DELETE FROM generation_request WHERE owner_id=$1',[admin]);
  await owner.query('DELETE FROM auth_user WHERE id=$1',[admin]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});

describe('AI model choice',()=>{
  it('records the chosen models on each request and runs on them, keeping earlier requests on theirs',async()=>{
    await setModelChoice(pool,admin,config,{text:null,image:null,quality:null});
    const first=await lesson();
    await setModelChoice(pool,admin,config,{text:'gpt-6-luna',image:'gpt-image-2.6-flare',quality:'high'});
    expect((await aiConfigFor(pool,admin,config)).models).toMatchObject({text:'gpt-6-luna',image:'gpt-image-2.6-flare'});
    const second=await lesson();
    expect(await runQueuedRequests(ctx,2)).toBe(2);
    const before=await getGenerationRequest(pool,admin,first.id),after=await getGenerationRequest(pool,admin,second.id);
    expect(before.request).toMatchObject({status:'ready_for_review',text_model:config.models.text,image_model:config.models.image,image_quality:config.imageQuality});
    expect(after.request).toMatchObject({status:'ready_for_review',text_model:'gpt-6-luna',image_model:'gpt-image-2.6-flare',image_quality:'high'});
    const image=after.attempts.find(a=>a.stage==='page_image')!,details=after.attempts.find(a=>a.stage==='lesson_details')!;
    expect(image.model).toBe('gpt-image-2.6-flare');expect(image.parameters.quality).toBe('high');expect(details.model).toBe('gpt-6-luna');
  });
  it('refuses models that are not listed and quality outside low, medium and high',async()=>{
    await expect(setModelChoice(pool,admin,config,{text:'made-up-model'})).rejects.toThrow(/listed text models/);
    await expect(setModelChoice(pool,admin,config,{quality:'ultra'})).rejects.toThrow(/low, medium or high/);
    await expect(setModelChoice(pool,admin,config,{text:'gpt-6-luna',extra:true})).rejects.toThrow(/Check the models/);
  });
  it('filters the request numbers by model and splits them by model',async()=>{
    const all=await requestAnalytics(pool,admin,config,{});
    const luna=await requestAnalytics(pool,admin,config,{model:'gpt-6-luna'});
    expect(all.stats.total).toBeGreaterThanOrEqual(2);expect(all.models).toEqual(expect.arrayContaining(['gpt-6-luna','gpt-image-2.6-flare']));
    expect(luna.stats.total).toBe(luna.requests.length);expect(luna.requests.every(r=>r.text_model==='gpt-6-luna'||r.image_model==='gpt-6-luna')).toBe(true);
    const row=luna.byModel.find(r=>r.model==='gpt-6-luna')!,flare=luna.byModel.find(r=>r.model==='gpt-image-2.6-flare')!;
    expect(row).toMatchObject({role:'text',ready:row.requests});expect(row.calls).toBeGreaterThanOrEqual(1);
    expect(flare).toMatchObject({role:'image',quality:'high'});
    expect((await requestAnalytics(pool,admin,config,{model:'gpt-6-luna',kind:'path'})).stats.total).toBe(0);
  });
});
