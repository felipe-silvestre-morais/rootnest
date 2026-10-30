import type {AiConfig} from '@/config/ai';
import {withContentActor} from '../db/content-context';
import {createFakeProvider} from './fake';
import {createOpenAiProvider} from './openai';
import {processRequest,type PipelineContext} from './pipeline';
import type {AiProvider} from './provider';

export function createProvider(config:AiConfig):AiProvider{
  return config.provider==='fake'?createFakeProvider():createOpenAiProvider({apiKey:config.apiKey,baseUrl:config.baseUrl,timeoutMs:config.timeoutMs});
}
// Processes queued requests one at a time. Returns how many were handled.
export async function runQueuedRequests(ctx:PipelineContext,limit=Infinity){
  if(!ctx.config.enabled||ctx.config.problem) return 0;
  let handled=0;
  while(handled<limit){
    const claimed=(await withContentActor(ctx.pool,null,client=>client.query('SELECT id,owner_id FROM claim_generation_request()'))).rows[0];
    if(!claimed?.id) break;
    await processRequest(ctx,claimed.id,claimed.owner_id);
    handled++;
  }
  return handled;
}
