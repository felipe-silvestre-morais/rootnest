import {readAiConfig} from '../src/config/ai';
import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {createProvider,runQueuedRequests} from '../src/server/ai/worker';
import {counter,gauge,log} from '../src/server/observability';
import {flushAnalytics} from '../src/server/analytics/track';

// Background worker for the admin AI pilot. Use --watch to keep polling; without it, drain the queue once.
const config=readAiConfig(),pool=createPool(process.env,8,'ai-worker'),store=createObjectStore();
const failures=counter('entrello.worker.loop.failures','{failure}','Worker loop or job failures.');
// The heartbeat: AiWorkerDown fires when this stops moving while the pilot is switched on.
let lastRun=Date.now()/1000;
gauge('entrello.worker.loop.last_run','s',()=>[[lastRun,{worker:'ai'}]],'When the worker last finished a polling loop (Unix seconds).');
gauge('entrello.ai.enabled','',()=>[[config.enabled&&!config.problem?1:0]],'1 when the AI pilot is configured and switched on.');
gauge('entrello.ai.budget','{USD}',()=>[[config.monthlyBudgetUsd]],'The configured monthly AI budget; alerts compare spend against it.');
let stopping=false;
process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
if(config.problem) log.error('ai.config_problem',undefined,{problem:config.problem});
else if(!config.enabled) log.warn('ai.disabled');
log.info('worker.started',{worker:'ai',provider:config.provider,watch:process.argv.includes('--watch')});
try{
  const ctx={pool,store,provider:createProvider(config),config};
  do{
    try{
      const handled=await runQueuedRequests(ctx);
      if(handled) console.log(`Processed ${handled} AI pilot request${handled>1?'s':''} with the ${config.provider} provider.`);
      lastRun=Date.now()/1000;
    }catch(error){
      // A database or storage blip shouldn't stop the worker; requests resume from their checkpoints.
      failures.add(1,{worker:'ai'});
      log.error('worker.loop_failed',error,{worker:'ai'});
      if(!process.argv.includes('--watch')) throw error;
    }
    if(!process.argv.includes('--watch')) break;
    await new Promise(resolve=>setTimeout(resolve,3000));
  }while(!stopping);
}finally{
  log.info('worker.stopped',{worker:'ai',reason:stopping?'signal':'done'});
  await flushAnalytics();await pool.end();store.close();
}
