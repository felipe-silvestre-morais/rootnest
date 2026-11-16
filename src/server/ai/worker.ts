import type {AiConfig} from '@/config/ai';
import {withContentActor} from '../db/content-context';
import {track} from '../analytics/track';
import {counter,histogram,log,slowSecondsBuckets,withLogContext} from '../observability';
import {createFakeProvider} from './fake';
import {createOpenAiProvider} from './openai';
import {processRequest,type PipelineContext} from './pipeline';
import type {AiProvider} from './provider';

const requests=counter('entrello.ai.requests','{request}','AI pilot requests finished, by kind and outcome.');
const requestTime=histogram('entrello.ai.request.duration','s',slowSecondsBuckets,'Time the worker spent on one AI pilot request.');
const kinds=new Set(['lesson','path','upload','page_edit','details_refresh','path_cover']);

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
    await withLogContext({job_kind:'ai_request',job_id:claimed.id},async()=>{
      const started=performance.now();
      await processRequest(ctx,claimed.id,claimed.owner_id);
      // The pipeline records its outcome in the row; read it back for metrics and analytics.
      const row=(await withContentActor(ctx.pool,claimed.owner_id,client=>client.query('SELECT kind,status FROM generation_request WHERE id=$1',[claimed.id]))).rows[0];
      const kind=kinds.has(row?.kind)?row.kind:'other',outcome=String(row?.status??'unknown'),seconds=(performance.now()-started)/1000;
      requestTime.record(seconds,{kind,outcome});
      requests.add(1,{kind,outcome});
      if(outcome!=='running'&&outcome!=='queued')track(ctx.pool,'ai_complete',{actor:claimed.owner_id,dims:{kind,outcome:outcome as 'failed'}});
      log.info('ai.requests_processed',{kind,outcome,duration_ms:Math.round(seconds*1000)});
    });
    handled++;
  }
  return handled;
}
