import {requireAdmin} from '@/server/authoring/http';
import {readAiConfig} from '@/config/ai';
import {getPool} from '@/server/db/client';
import {aiConfigFor} from '@/server/ai/service';
import {PathFlow,PilotFlow,ReadAloudFlow} from '@/components/ai/pilot-flow';
import {readVoiceConfig} from '@/config/voice';
import {voiceConfigFor} from '@/server/voice/service';
export const metadata={title:'How the AI pilot works'};
export default async function AiHowPage(){
  const actor=await requireAdmin(),config=await aiConfigFor(getPool(),actor.id,readAiConfig());
  const voice=await voiceConfigFor(getPool(),actor.id,readVoiceConfig());
  return <><PilotFlow config={config}/><ReadAloudFlow config={config} voice={{model:voice.model,voice:voice.voice,fake:voice.provider==='fake'}}/><PathFlow config={config}/></>;
}
