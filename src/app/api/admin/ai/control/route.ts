import {adminRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {promptSettings,setModelChoice,setPilotPaused,setPromptTemplate,type PromptKind} from '@/server/ai/service';
import {readAiConfig} from '@/config/ai';
import {ContentError} from '@/features/authoring/document';
import {setVoiceChoice} from '@/server/voice/service';
// Operational kill switch: pausing stops new provider calls at the next stage. {prompt, text} saves one prompt; a null text resets it.
// {models:{text, image, quality}} chooses the models new requests use; nulls return to the deployment defaults.
// {voice} chooses the read-aloud voice; null returns to VOICE_NAME.
export async function POST(request:Request){try{
  const actor=await adminRequest(request,true),body=await documentBody(request);
  if('models' in body){await setModelChoice(getPool(),actor.id,readAiConfig(),body.models);return new Response(null,{status:204});}
  if('voice' in body){await setVoiceChoice(getPool(),actor.id,body.voice);return new Response(null,{status:204});}
  if('prompt' in body){
    if(typeof body.prompt!=='string'||!Object.hasOwn(promptSettings,body.prompt)) throw new ContentError('Choose a prompt to save.');
    await setPromptTemplate(getPool(),actor.id,body.text,body.prompt as PromptKind);return new Response(null,{status:204});
  }
  if(typeof body.paused!=='boolean') throw new ContentError('Choose pause or resume.');
  await setPilotPaused(getPool(),actor.id,body.paused);return new Response(null,{status:204});
}catch(error){return apiError(error);}}
