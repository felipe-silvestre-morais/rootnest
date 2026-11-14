import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {cleanupMedia} from '../src/server/media/service';
import {runJob} from './lib/job';
const pool=createPool(process.env,8,'job'),store=createObjectStore();
try{
  await runJob('cleanup-media',async()=>{console.log(`Removed ${await cleanupMedia(pool,store)} queued storage objects. Private object details were not logged.`);});
  if(process.exitCode) console.error('Asset cleanup needs attention. Check database/storage configuration and retry.');
}finally{await pool.end();store.close();}
