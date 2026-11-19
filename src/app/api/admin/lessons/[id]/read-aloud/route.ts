import {adminRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {readVoiceConfig} from '@/config/voice';
import {readAiConfig} from '@/config/ai';
import {createVoiceProvider} from '@/server/voice/provider';
import {makeReadAloud,voiceConfigFor} from '@/server/voice/service';
export const maxDuration=300;
// POST makes the read-aloud audio from the lesson's saved script, in the voice chosen on the AI pilot's Models tab.
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=await adminRequest(request,true),config=await voiceConfigFor(getPool(),actor.id,readVoiceConfig());
  return Response.json(await makeReadAloud(getPool(),getObjectStore(),actor.id,validId((await params).id),config,createVoiceProvider(config),readAiConfig().monthlyBudgetUsd),{status:201});
}catch(error){return apiError(error);}}
