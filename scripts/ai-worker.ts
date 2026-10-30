import {readAiConfig} from '../src/config/ai';
import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {createProvider,runQueuedRequests} from '../src/server/ai/worker';

// Background worker for the admin AI pilot. Use --watch to keep polling; without it, drain the queue once.
const config=readAiConfig(),pool=createPool(),store=createObjectStore();
let stopping=false;
process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
if(config.problem) console.error(`AI pilot is not configured: ${config.problem}`);
else if(!config.enabled) console.error('AI pilot is switched off (AI_PILOT_ENABLED is not true). No requests were processed.');
try{
  const ctx={pool,store,provider:createProvider(config),config};
  do{
    const handled=await runQueuedRequests(ctx);
    if(handled) console.log(`Processed ${handled} AI pilot request${handled>1?'s':''} with the ${config.provider} provider.`);
    if(!process.argv.includes('--watch')) break;
    await new Promise(resolve=>setTimeout(resolve,3000));
  }while(!stopping);
}finally{await pool.end();store.close();}
