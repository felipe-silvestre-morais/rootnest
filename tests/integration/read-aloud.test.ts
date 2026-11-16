import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,ingestImage} from '@/server/media/service';
import {createLesson,deleteDraftLesson,getLesson,saveLesson} from '@/server/authoring/service';
import {readVoiceConfig} from '@/config/voice';
import {createFakeVoiceProvider} from '@/server/voice/provider';
import {makeReadAloud,readAloudAudio} from '@/server/voice/service';
import {resumeGenerationRequest} from '@/server/ai/service';
import {withContentActor} from '@/server/db/content-context';
import {submitForReview} from '@/server/editorial/service';
import {createContribution} from '@/server/contributions/service';
import {emptyLesson} from '@/features/authoring/document';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'entrello-test'});
const admin=`voice-admin-${randomUUID()}`,parent=`voice-parent-${randomUUID()}`;
const config=readVoiceConfig({APP_ENV:'development',VOICE_PROVIDER:'fake'}),voice=createFakeVoiceProvider(),budget=25;
let topicId:string,assetId:string;
const script='[warmly] Hello there! Today we look at circles. [curious] Can you find one?';
const lesson=(origin:'ai'|'platform',narration?:string)=>createLesson(pool,admin,{...emptyLesson(topicId),title:'Circles everywhere',ageMin:4,ageMax:6,objectives:['Find a circle'],pages:[{assetId,alt:'A page of circles.'}],...(narration===undefined?{}:{narration})},origin);

beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES('voice-test','Voice test') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('voice-test',$1,'Circles') RETURNING id",[randomUUID()])).rows[0].id;
  const image=await sharp({create:{width:620,height:877,channels:3,background:'#fff8e6'}}).png().toBuffer();
  assetId=(await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
});
afterAll(async()=>{
  const keys=(await owner.query("SELECT n.audio_key FROM lesson_narration n JOIN lesson_revision r ON r.id=n.revision_id JOIN lesson l ON l.id=r.lesson_id WHERE l.owner_id=$1 AND n.audio_key IS NOT NULL",[admin])).rows;
  for(const row of keys) await store.remove(row.audio_key).catch(()=>{});
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});

describe('read-aloud',()=>{
  it('keeps an AI lesson\'s script, makes audio from it and marks the audio out of date when the script changes',async()=>{
    const {revisionId}=await lesson('ai',script);
    const loaded=await getLesson(pool,admin,revisionId);
    expect(loaded.document.narration).toBe(script);expect(loaded.audio).toBeNull();
    await expect(readAloudAudio(pool,admin,revisionId)).rejects.toMatchObject({status:404});
    const made=await makeReadAloud(pool,store,admin,revisionId,config,voice,budget);
    expect(made.fresh).toBe(true);
    const audio=await readAloudAudio(pool,admin,revisionId);
    expect(audio.type).toBe('audio/wav');expect((await store.get(audio.key)).subarray(0,4).toString()).toBe('RIFF');
    // A private draft's audio is not for anyone else.
    await expect(readAloudAudio(pool,null,revisionId)).rejects.toMatchObject({status:404});
    await expect(readAloudAudio(pool,parent,revisionId)).rejects.toMatchObject({status:404});
    await saveLesson(pool,admin,revisionId,{...loaded.document,narration:`${script} [cheerfully] Goodbye!`},loaded.editVersion);
    const edited=await getLesson(pool,admin,revisionId);
    expect(edited.document.narration).toContain('Goodbye');expect(edited.audio).toMatchObject({fresh:false});
    // Regenerating replaces the file and is fresh again.
    await makeReadAloud(pool,store,admin,revisionId,config,voice,budget);
    const again=await readAloudAudio(pool,admin,revisionId);
    expect(again.key).not.toBe(audio.key);await expect(store.get(audio.key)).rejects.toBeTruthy();
    expect((await getLesson(pool,admin,revisionId)).audio).toMatchObject({fresh:true});
  });
  it('is only for AI lessons with a saved script, and only for administrators',async()=>{
    const platform=await lesson('platform');
    expect((await getLesson(pool,admin,platform.revisionId)).document.narration).toBeUndefined();
    await expect(makeReadAloud(pool,store,admin,platform.revisionId,config,voice,budget)).rejects.toMatchObject({status:409});
    const empty=await lesson('ai');
    expect((await getLesson(pool,admin,empty.revisionId)).document.narration).toBe('');
    await expect(makeReadAloud(pool,store,admin,empty.revisionId,config,voice,budget)).rejects.toMatchObject({status:400});
    const ai=await lesson('ai',script);
    await expect(makeReadAloud(pool,store,parent,ai.revisionId,config,voice,budget)).rejects.toMatchObject({status:403});
    await expect(makeReadAloud(pool,store,admin,ai.revisionId,{...config,problem:'Set OPENAI_API_KEY to make read-aloud audio.'},voice,budget)).rejects.toMatchObject({status:503});
    await expect(makeReadAloud(pool,store,admin,ai.revisionId,config,{name:'broken',speak:async()=>{throw new Error('down');}},budget)).rejects.toMatchObject({status:502});
  });
});

describe('read-aloud with OpenAI',()=>{
  it('sends the script without audio tags, records what it cost, and flags a reading that strays',async()=>{
    const {revisionId}=await lesson('ai',script);
    const heard:string[]=[];
    const paid=readVoiceConfig({APP_ENV:'development',OPENAI_API_KEY:'sk-test'});
    const stray={name:'openai',speak:async(text:string,style:string)=>{heard.push(text);expect(style).toMatch(/playful/);return {...await voice.speak(text,style),transcript:'Hello there! Something else entirely.',usage:{textIn:200,audioOut:1000}};}};
    const made=await makeReadAloud(pool,store,admin,revisionId,paid,stray,budget);
    expect(heard).toEqual(['Hello there! Today we look at circles. Can you find one?']);
    expect(made.mismatch).toBe(true);expect((await getLesson(pool,admin,revisionId)).audio).toMatchObject({fresh:true,mismatch:true});
    // Each audio is an AI pilot request with one traced call: the words sent, the transcript, the tokens and the cost.
    const requests=(await owner.query("SELECT g.id,g.status,g.provider,g.voice_model,g.voice_name,g.total_cost_usd::float AS cost,g.outcome FROM generation_request g WHERE g.kind='read_aloud' AND g.input->>'revisionId'=$1",[revisionId])).rows;
    expect(requests).toEqual([expect.objectContaining({id:made.requestId,status:'ready_for_review',provider:'openai',voice_model:'gpt-realtime-2.1-mini',voice_name:'cedar',cost:0.02012,outcome:expect.stringMatching(/left out about/)})]);
    const call=(await owner.query('SELECT stage,model,user_prompt,text_input_tokens,output_tokens,cost_usd::float AS cost,cost_basis,status,response FROM generation_attempt WHERE request_id=$1',[made.requestId])).rows;
    expect(call).toEqual([expect.objectContaining({stage:'read_aloud',model:'gpt-realtime-2.1-mini',user_prompt:'Hello there! Today we look at circles. Can you find one?',text_input_tokens:200,output_tokens:1000,cost:0.02012,cost_basis:'reported',status:'succeeded',response:expect.objectContaining({transcript:'Hello there! Something else entirely.'})})]);
    expect(await withContentActor(pool,admin,async client=>Number((await client.query("SELECT ai_month_spend('openai') AS spent")).rows[0].spent))).toBeGreaterThanOrEqual(0.02012);
    // A faithful reading clears the flag, and the replaced audio still counts toward the budget.
    await makeReadAloud(pool,store,admin,revisionId,config,voice,budget);
    expect((await getLesson(pool,admin,revisionId)).audio).toMatchObject({mismatch:false});
    expect((await owner.query("SELECT FROM generation_request WHERE kind='read_aloud' AND input->>'revisionId'=$1",[revisionId])).rowCount).toBe(2);
  });
  it('makes no call when the month budget is used up or the script is only tags',async()=>{
    let calls=0;const counted={name:'openai',speak:async(text:string,style:string)=>{calls++;return voice.speak(text,style);}};
    const paid=readVoiceConfig({APP_ENV:'development',OPENAI_API_KEY:'sk-test'});
    const ai=await lesson('ai',script);
    await expect(makeReadAloud(pool,store,admin,ai.revisionId,paid,counted,0)).rejects.toMatchObject({status:429,message:expect.stringMatching(/budget/)});
    const tags=await lesson('ai','[warmly] [pause] [giggles]');
    await expect(makeReadAloud(pool,store,admin,tags.revisionId,paid,counted,budget)).rejects.toMatchObject({status:400});
    expect(calls).toBe(0);
    // The budget stop is recorded as a request with no call; the tags-only script records nothing.
    const stopped=(await owner.query("SELECT g.status,(SELECT count(*)::int FROM generation_attempt a WHERE a.request_id=g.id) AS calls,g.input->>'revisionId' AS revision FROM generation_request g WHERE g.kind='read_aloud' AND g.input->>'revisionId'=ANY($1)",[[ai.revisionId,tags.revisionId]])).rows;
    expect(stopped).toEqual([{status:'budget_stopped',calls:0,revision:ai.revisionId}]);
  });
  it('records a failed call, is never claimed by the worker and cannot be resumed',async()=>{
    const {revisionId}=await lesson('ai',script);
    await expect(makeReadAloud(pool,store,admin,revisionId,config,{name:'broken',speak:async()=>{throw new Error('down');}},budget)).rejects.toMatchObject({status:502});
    const failed=(await owner.query("SELECT g.id,g.status,a.status AS call FROM generation_request g JOIN generation_attempt a ON a.request_id=g.id WHERE g.kind='read_aloud' AND g.input->>'revisionId'=$1",[revisionId])).rows;
    expect(failed).toEqual([expect.objectContaining({status:'failed',call:'failed'})]);
    // Claim everything the worker could take, inside a transaction that is rolled back so other tests' requests stay put.
    const client=await owner.connect(),claimed:string[]=[];
    try{
      await client.query('BEGIN');await client.query("UPDATE ai_pilot_control SET paused=false");
      await client.query("UPDATE generation_request SET status='queued' WHERE id=$1",[failed[0].id]);
      for(let i=0;i<500;i++){const row=(await client.query('SELECT id FROM claim_generation_request()')).rows[0];if(!row)break;claimed.push(row.id);}
    }finally{await client.query('ROLLBACK');client.release();}
    expect(claimed).not.toContain(failed[0].id);
    await expect(resumeGenerationRequest(pool,admin,failed[0].id)).rejects.toMatchObject({status:409});
  });
});

describe('deleting a draft lesson',()=>{
  it('lets an administrator delete a never-published lesson with its read-aloud audio, and nothing else',async()=>{
    const {revisionId,lessonId}=await lesson('ai',script);
    await makeReadAloud(pool,store,admin,revisionId,config,voice,budget);
    const key=(await readAloudAudio(pool,admin,revisionId)).key;
    await expect(deleteDraftLesson(pool,parent,revisionId)).rejects.toMatchObject({status:403});
    const result=await deleteDraftLesson(pool,admin,revisionId);
    expect(result).toMatchObject({deleted:true,audio:[key]});
    expect((await owner.query('SELECT FROM lesson WHERE id=$1',[lessonId])).rowCount).toBe(0);
    await expect(getLesson(pool,admin,revisionId)).rejects.toMatchObject({status:404});
    await expect(deleteDraftLesson(pool,admin,revisionId)).rejects.toMatchObject({status:404});
  });
  it('keeps lessons waiting for review, published lessons and parents\' lessons',async()=>{
    const pending=await createLesson(pool,admin,{...emptyLesson(topicId),title:'Circles to review',tags:['circles'],description:'Find circles at home with a grown-up.',ageMin:4,ageMax:6,objectives:['Find a circle'],pages:[{assetId,alt:'A page of circles.'}]});
    await submitForReview(pool,admin,pending.revisionId,0);
    await expect(deleteDraftLesson(pool,admin,pending.revisionId)).rejects.toMatchObject({status:409});
    const image=await sharp({create:{width:620,height:877,channels:3,background:'#eef'}}).png().toBuffer();
    const parentAsset=(await ingestImage(pool,store,parent,image,{contentType:'image/png',name:'mine.png',origin:'human',rights:'Made by me',licence:'Original work'})).id;
    const contributed=await createContribution(pool,parent,{...emptyLesson(topicId),title:'My circles',ageMin:4,ageMax:6,pages:[{assetId:parentAsset,alt:'Circles.'}]});
    await expect(deleteDraftLesson(pool,admin,contributed.revisionId)).rejects.toMatchObject({status:409});
  });
});
