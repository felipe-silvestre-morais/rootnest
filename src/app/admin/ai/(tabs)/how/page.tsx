import {requireAdmin} from '@/server/authoring/http';
import {readAiConfig} from '@/config/ai';
import {getPool} from '@/server/db/client';
import {aiConfigFor} from '@/server/ai/service';
import {PathFlow,PilotFlow} from '@/components/ai/pilot-flow';
export const metadata={title:'How the AI pilot works'};
export default async function AiHowPage(){
  const actor=await requireAdmin(),config=await aiConfigFor(getPool(),actor.id,readAiConfig());
  return <><PilotFlow config={config}/><PathFlow config={config}/></>;
}
