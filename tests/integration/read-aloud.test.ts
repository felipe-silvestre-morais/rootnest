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
    const charges=(await owner.query('SELECT provider,model,voice,cost_usd::float AS cost FROM read_aloud_charge WHERE revision_id=$1',[revisionId])).rows;
    expect(charges).toEqual([{provider:'openai',model:'gpt-realtime-2.1-mini',voice:'cedar',cost:0.02012}]);
    // A faithful reading clears the flag, and the replaced audio still counts toward the budget.
    await makeReadAloud(pool,store,admin,revisionId,config,voice,budget);
    expect((await getLesson(pool,admin,revisionId)).audio).toMatchObject({mismatch:false});
    expect((await owner.query('SELECT FROM read_aloud_charge WHERE revision_id=$1',[revisionId])).rowCount).toBe(2);
  });
  it('makes no call when the month budget is used up or the script is only tags',async()=>{
    let calls=0;const counted={name:'openai',speak:async(text:string,style:string)=>{calls++;return voice.speak(text,style);}};
    const paid=readVoiceConfig({APP_ENV:'development',OPENAI_API_KEY:'sk-test'});
    const ai=await lesson('ai',script);
    await expect(makeReadAloud(pool,store,admin,ai.revisionId,paid,counted,0)).rejects.toMatchObject({status:429,message:expect.stringMatching(/budget/)});
    const tags=await lesson('ai','[warmly] [pause] [giggles]');
    await expect(makeReadAloud(pool,store,admin,tags.revisionId,paid,counted,budget)).rejects.toMatchObject({status:400});
    expect(calls).toBe(0);
    expect((await owner.query('SELECT FROM read_aloud_charge WHERE revision_id=ANY($1)',[[ai.revisionId,tags.revisionId]])).rowCount).toBe(0);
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
