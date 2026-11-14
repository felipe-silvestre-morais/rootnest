import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import type {VoiceConfig} from '@/config/voice';
import {ContentError} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {consumeLimit} from '../auth/rate-limit';
import type {ObjectStore} from '../media/store';
import {VoiceError,type VoiceProvider} from './provider';
import {histogram,log,slowSecondsBuckets} from '../observability';

const voiceTime=histogram('rootnest.voice.request.duration','s',slowSecondsBuckets,'Read-aloud provider calls by outcome.');

export const readAloudCost=(script:string,config:VoiceConfig)=>config.provider==='fake'?0:Math.round(script.length*config.usdPer1kChars/10)/100;

// Turns an AI lesson's saved read-aloud script into audio. The provider call runs outside a transaction; the audio is
// kept only if the script is still the one it was made from.
export async function makeReadAloud(pool:Pool,store:ObjectStore,actor:string,id:string,config:VoiceConfig,provider:VoiceProvider){
  if(config.problem) throw new ContentError(config.problem,503);
  const script=await withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const row=(await client.query('SELECT l.origin,n.script FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id LEFT JOIN lesson_narration n ON n.revision_id=r.id WHERE r.id=$1',[id])).rows[0];
    if(!row) throw new ContentError('This lesson could not be found.',404);
    if(row.origin!=='ai') throw new ContentError('Read-aloud audio is for AI lessons.',409);
    if(!row.script?.trim()) throw new ContentError('Write the read-aloud script and save the lesson first.');
    return row.script as string;
  });
  const limit=await consumeLimit(pool,`read-aloud:${actor}`,20,3600);
  if(!limit.allowed) throw new ContentError('Too much audio was made in the last hour. Please try again later.',429);
  let speech;
  const started=performance.now();
  try{speech=await provider.speak(script);voiceTime.record((performance.now()-started)/1000,{provider:provider.name,outcome:'ok'});}
  catch(error){voiceTime.record((performance.now()-started)/1000,{provider:provider.name,outcome:'error'});log.error('voice.provider_failed',error instanceof VoiceError?{name:'VoiceError',status:error.status}:error,{provider:provider.name});throw new ContentError(error instanceof VoiceError?error.message:'The audio could not be made. Please try again.',502);}
  if(!speech.bytes.length) throw new ContentError('The voice provider returned no audio. Please try again.',502);
  const hash=createHash('sha256').update(`${provider.name}\n${config.model}\n${config.voiceId}\n${script}`).digest('hex').slice(0,24);
  const key=`audio/${id}/${hash}.${speech.contentType==='audio/wav'?'wav':'mp3'}`;
  await store.put(key,speech.bytes,speech.contentType);
  const saved=await withContentActor(pool,actor,async client=>{
    const before=(await client.query('SELECT audio_key FROM lesson_narration WHERE revision_id=$1 AND script=$2 FOR UPDATE',[id,script])).rows[0];
    if(!before) return null;
    const row=(await client.query(`UPDATE lesson_narration SET audio_key=$2,audio_type=$3,audio_script=script,audio_bytes=$4,audio_provider=$5,audio_model=$6,audio_voice=$7,audio_cost_usd=$8,audio_created_by=$9,audio_created_at=now()
      WHERE revision_id=$1 RETURNING audio_created_at`,[id,key,speech.contentType,speech.bytes.length,provider.name,config.model,config.voiceId||null,readAloudCost(script,config),actor])).rows[0];
    return {previous:before.audio_key as string|null,createdAt:row.audio_created_at as string};
  });
  if(!saved){await store.remove(key).catch(()=>{});throw new ContentError('The script changed while the audio was being made. Save the lesson and try again.',409);}
  if(saved.previous&&saved.previous!==key) await store.remove(saved.previous).catch(()=>{});
  return {createdAt:saved.createdAt,fresh:true};
}

// The audio anyone who can see the lesson may play. Administrators also hear audio made from an earlier script.
export async function readAloudAudio(pool:Pool,actor:string|null,id:string){
  return withContentActor(pool,actor,async client=>{
    const row=(await client.query('SELECT audio_key,audio_type,audio_script IS NOT DISTINCT FROM script AS fresh,app_is_admin() AS admin FROM lesson_narration WHERE revision_id=$1 AND audio_key IS NOT NULL',[id])).rows[0];
    if(!row||!row.fresh&&!row.admin) throw new ContentError('This lesson has no read-aloud audio.',404);
    return {key:row.audio_key as string,type:row.audio_type as string};
  });
}
