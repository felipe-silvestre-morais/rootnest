import {assertPremium,premiumMessages} from '@/server/access/premium';
import {createHash} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {isVoice,type VoiceConfig} from '@/config/voice';
import {ContentError} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {consumeLimit} from '../auth/rate-limit';
import type {ObjectStore} from '../media/store';
import {VoiceError,type VoiceProvider} from './provider';
import {scriptMismatch,spokenText} from './spoken';
import {readAloudCost,readAloudEstimate} from './cost';
import {histogram,log,slowSecondsBuckets} from '../observability';

const voiceTime=histogram('entrello.voice.request.duration','s',slowSecondsBuckets,'Read-aloud provider calls by outcome.');
// More than this share of the script missing from the transcript marks the audio for an admin to listen to.
export const MISMATCH_LIMIT=0.05;
export const READ_ALOUD_PROMPT_VERSION='read-aloud-1';

// The voice chosen on the AI pilot's Models tab, over the deployment's VOICE_NAME. A choice no longer offered is ignored.
export const voiceChoice=async(client:PoolClient)=>({voice:((await client.query('SELECT voice_name FROM ai_pilot_control')).rows[0]?.voice_name as string|null)??null});
export const applyVoice=(config:VoiceConfig,choice:{voice:string|null}):VoiceConfig=>isVoice(choice.voice)?{...config,voice:choice.voice}:config;
export const voiceConfigFor=(pool:Pool,actor:string,config:VoiceConfig)=>withContentActor(pool,actor,async client=>applyVoice(config,await voiceChoice(client)));
export async function setVoiceChoice(pool:Pool,actor:string,body:unknown){
  if(body!==null&&!isVoice(body)) throw new ContentError('Choose one of the listed voices.');
  await withContentActor(pool,actor,async client=>{await assertAdmin(client);await client.query('UPDATE ai_pilot_control SET voice_name=$1,updated_by=$2,updated_at=now()',[body,actor]);});
}

const isWord=(word:string)=>/[\p{L}\p{N}]/u.test(word);
const audioSeconds=(bytes:number,type:string)=>type==='audio/mpeg'?Math.round(bytes*8/64000):null;
const clock=(seconds:number)=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
type Call={status:'succeeded'|'failed';cost:number;usage?:{textIn:number;audioOut:number};providerId?:string|null;response?:object;error?:string};

// Turns an AI lesson's saved read-aloud script into audio. Audio tags are removed before it is spoken. Every attempt
// is an AI pilot request of kind read_aloud with one traced call, so its text, transcript, tokens, cost and time show
// on the AI pilot and count toward the month's spend. The provider call runs outside a transaction; the audio is kept
// only if the script is still the one it was made from, but the call is recorded either way, because it was paid for.
export async function makeReadAloud(pool:Pool,store:ObjectStore,actor:string,id:string,config:VoiceConfig,provider:VoiceProvider,budgetUsd:number){
  if(config.problem) throw new ContentError(config.problem,503);
  const lesson=await withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const row=(await client.query('SELECT l.origin,l.primary_topic_id,r.age_min,r.age_max,n.script FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id LEFT JOIN lesson_narration n ON n.revision_id=r.id WHERE r.id=$1',[id])).rows[0];
    if(!row) throw new ContentError('This lesson could not be found.',404);
    if(row.origin!=='ai') throw new ContentError('Read-aloud audio is for AI lessons.',409);
    // A script of only tags and pauses has nothing to say.
    if(!isWord(spokenText(row.script??''))) throw new ContentError('Write the read-aloud script and save the lesson first.');
    if((await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new ContentError('The AI pilot is paused. Resume it on the AI pilot page to make audio.',503);
    // Audio left half-made by a server that stopped mid-call.
    await client.query("UPDATE generation_request SET status='failed',outcome='Stopped before the audio was finished.',completed_at=now(),locked_until=null WHERE kind='read_aloud' AND status='running' AND locked_until<now()");
    const month=(await client.query('SELECT ai_month_spend($1)::float AS spent',[config.provider])).rows[0]?.spent;
    return {script:row.script as string,topicId:row.primary_topic_id as string,ageMin:row.age_min as number,ageMax:row.age_max as number,spent:month==null?null:Number(month)};
  });
  const script=lesson.script,spoken=spokenText(script),estimate=readAloudEstimate(script,config);
  const input={revisionId:id,topicId:lesson.topicId,ageMin:lesson.ageMin,ageMax:lesson.ageMax,voice:config.voice,words:spoken.split(' ').filter(isWord).length};
  const open=(status:'running'|'budget_stopped',outcome='')=>withContentActor(pool,actor,async client=>(await client.query(
    `INSERT INTO generation_request(owner_id,kind,status,input,provider,prompt_version,outcome,started_at,completed_at,locked_until,voice_model,voice_name)
     VALUES($1,'read_aloud',$2,$3,$4,$5,$6,now(),CASE WHEN $2='running' THEN NULL ELSE now() END,CASE WHEN $2='running' THEN now()+make_interval(secs=>$7::float/1000+60) END,$8,$9) RETURNING id`,
    [actor,status,JSON.stringify(input),config.provider,READ_ALOUD_PROMPT_VERSION,outcome,config.timeoutMs,config.model,config.voice])).rows[0].id as string);
  if(lesson.spent===null) throw new ContentError("This month's AI spend could not be read, so no audio was made.",503);
  if(lesson.spent+estimate>budgetUsd){
    const message="This month's AI budget is used up. Audio can be made next month, or after the budget is raised.";
    await open('budget_stopped',message);throw new ContentError(message,429);
  }
  const limit=await consumeLimit(pool,`read-aloud:${actor}`,20,3600);
  if(!limit.allowed) throw new ContentError('Too much audio was made in the last hour. Please try again later.',429);
  const requestId=await open('running'),started=performance.now();
  // One call in the trace: the style as the system prompt, the exact words sent, and what came back.
  const trace=async(client:PoolClient,call:Call,status:'ready_for_review'|'failed',outcome:string)=>{
    await client.query(`INSERT INTO generation_attempt(request_id,stage,provider,model,prompt_version,system_prompt,user_prompt,parameters,response,provider_request_id,text_input_tokens,output_tokens,estimated_usd,cost_usd,cost_basis,status,error,latency_ms,settled_at)
      VALUES($1,'read_aloud',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())`,
      [requestId,config.provider,config.model,READ_ALOUD_PROMPT_VERSION,config.style,spoken,JSON.stringify({voice:config.voice,instruction:'Say exactly the following, word for word, adding nothing before or after it.',audio:'24 kHz PCM, saved as 64 kbps MP3'}),
       call.response?JSON.stringify(call.response):null,call.providerId??null,call.usage?.textIn??0,call.usage?.audioOut??0,estimate,call.cost,config.provider==='fake'||!call.usage?'none':'reported',call.status,(call.error??'').slice(0,1000),Math.round(performance.now()-started)]);
    await client.query('UPDATE generation_request SET status=$2,outcome=$3,total_cost_usd=$4,completed_at=now(),locked_until=null WHERE id=$1',[requestId,status,outcome.slice(0,2000),call.cost]);
  };
  let speech;
  try{speech=await provider.speak(spoken,config.style);voiceTime.record((performance.now()-started)/1000,{provider:provider.name,outcome:'ok'});}
  catch(error){
    voiceTime.record((performance.now()-started)/1000,{provider:provider.name,outcome:'error'});log.error('voice.provider_failed',error instanceof VoiceError?{name:'VoiceError',status:error.status}:error,{provider:provider.name});
    const message=error instanceof VoiceError?error.message:'The audio could not be made. Please try again.';
    await withContentActor(pool,actor,client=>trace(client,{status:'failed',cost:0,error:message},'failed',message));
    throw new ContentError(message,502);
  }
  const cost=readAloudCost(speech.usage,config),missing=scriptMismatch(spoken,speech.transcript),mismatch=missing>MISMATCH_LIMIT,seconds=audioSeconds(speech.bytes.length,speech.contentType);
  const call:Call={status:'succeeded',cost,usage:speech.usage,providerId:speech.requestId,
    response:{transcript:speech.transcript,missingFromScript:missing,audioBytes:speech.bytes.length,audioSeconds:seconds,contentType:speech.contentType}};
  if(!speech.bytes.length){
    const message='The voice provider returned no audio. Please try again.';
    await withContentActor(pool,actor,client=>trace(client,{...call,status:'failed',error:message},'failed',message));throw new ContentError(message,502);
  }
  const hash=createHash('sha256').update(`${provider.name}\n${config.model}\n${config.voice}\n${config.style}\n${script}`).digest('hex').slice(0,24);
  const key=`audio/${id}/${hash}.${speech.contentType==='audio/wav'?'wav':'mp3'}`;
  await store.put(key,speech.bytes,speech.contentType);
  const length=seconds===null?'':` (${clock(seconds)})`,changed='The script changed while the audio was being made, so it was not kept. Save the lesson and generate it again.';
  const saved=await withContentActor(pool,actor,async client=>{
    const before=(await client.query('SELECT audio_key FROM lesson_narration WHERE revision_id=$1 AND script=$2 FOR UPDATE',[id,script])).rows[0];
    if(!before){await trace(client,call,'failed',changed);return null;}
    const row=(await client.query(`UPDATE lesson_narration SET audio_key=$2,audio_type=$3,audio_script=script,audio_bytes=$4,audio_provider=$5,audio_model=$6,audio_voice=$7,audio_cost_usd=$8,audio_created_by=$9,audio_created_at=now(),audio_mismatch=$10
      WHERE revision_id=$1 RETURNING audio_created_at`,[id,key,speech.contentType,speech.bytes.length,config.provider,config.model,config.voice,cost,actor,mismatch])).rows[0];
    await trace(client,call,'ready_for_review',mismatch
      ?`Audio ready${length}, but the voice left out about ${Math.round(missing*100)}% of the script. Listen before publishing.`
      :`Audio ready${length}. The voice read the script word for word.`);
    return {previous:before.audio_key as string|null,createdAt:row.audio_created_at as string};
  });
  if(!saved){await store.remove(key).catch(()=>{});throw new ContentError(changed,409);}
  if(saved.previous&&saved.previous!==key) await store.remove(saved.previous).catch(()=>{});
  return {createdAt:saved.createdAt,fresh:true,mismatch,cost,requestId};
}

// The audio Premium parents (and staff) who can see the lesson may play. Administrators also hear audio made from an earlier script.
export async function readAloudAudio(pool:Pool,actor:string|null,id:string){
  return withContentActor(pool,actor,async client=>{
    const row=(await client.query('SELECT audio_key,audio_type,audio_script IS NOT DISTINCT FROM script AS fresh,app_is_admin() AS admin FROM lesson_narration WHERE revision_id=$1 AND audio_key IS NOT NULL',[id])).rows[0];
    if(!row||!row.fresh&&!row.admin) throw new ContentError('This lesson has no read-aloud audio.',404);
    // Read-aloud is a Premium perk on every lesson, free ones included.
    await assertPremium(client,premiumMessages.audio);
    return {key:row.audio_key as string,type:row.audio_type as string};
  });
}
