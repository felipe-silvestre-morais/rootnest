import {requireAdmin} from '@/server/authoring/http';
import {readAiConfig} from '@/config/ai';
import {PathFlow,PilotFlow} from '@/components/ai/pilot-flow';
export const metadata={title:'How the AI pilot works'};
export default async function AiHowPage(){
  await requireAdmin();const config=readAiConfig();
  return <><PilotFlow config={config}/><PathFlow config={config}/></>;
}
