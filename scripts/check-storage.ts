import {createObjectStore} from '../src/server/media/store';
const store=createObjectStore();
try{await store.check();console.log('Private storage is reachable with server credentials. No object was uploaded.');}
catch{console.error('Storage readiness failed. Check the private bucket, endpoint and credentials.');process.exitCode=1;}
finally{store.close();}
