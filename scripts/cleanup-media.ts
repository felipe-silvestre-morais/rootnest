import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {cleanupMedia} from '../src/server/media/service';
const pool=createPool(),store=createObjectStore();
try{console.log(`Removed ${await cleanupMedia(pool,store)} queued storage objects. Private object details were not logged.`);}
catch{console.error('Asset cleanup needs attention. Check database/storage configuration and retry.');process.exitCode=1;}
finally{await pool.end();store.close();}
