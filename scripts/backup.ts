// Writes a restorable backup: a PostgreSQL custom-format dump, every stored media object
// and a checksummed manifest. Backups contain personal data: keep them private and encrypted.
//   npm run backup [-- --dir=path]
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {pgTool} from './lib/postgres-tools';
import {countedTables} from './lib/backup-manifest';

const databaseUrl=process.env.MIGRATION_DATABASE_URL??'';
if(!databaseUrl)throw new Error('Set MIGRATION_DATABASE_URL to the database owner connection.');
const root=resolve(process.argv.find(arg=>arg.startsWith('--dir='))?.slice(6)??process.env.BACKUP_DIR??'backups');
const folder=join(root,new Date().toISOString().replace(/[:.]/g,'-'));
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const pool=createPool({...process.env,DATABASE_URL:databaseUrl}),store=createObjectStore();
try{
  await mkdir(join(folder,'media'),{recursive:true});
  // Counted in one snapshot just before the dump; a busy site may differ slightly.
  const counts:Record<string,number>={};
  for(const table of countedTables)counts[table]=(await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
  const migrations=(await pool.query('SELECT name FROM entrello_migration ORDER BY name')).rows.map(row=>row.name as string);
  await pgTool('pg_dump',databaseUrl,['--format=custom','--no-password'],{output:join(folder,'database.dump')});
  const dump=await readFile(join(folder,'database.dump'));
  const media:{key:string;bytes:number;sha256:string}[]=[];
  for(const key of await store.list()){
    if(key.split('/').some(part=>part===''||part==='..'))throw new Error('Refusing an unsafe object key.');
    const bytes=await store.get(key),target=join(folder,'media',...key.split('/'));
    await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes);media.push({key,bytes:bytes.length,sha256:sha(bytes)});
  }
  const manifest={format:1,createdAt:new Date().toISOString(),bucket:store.bucket,database:{file:'database.dump',bytes:dump.length,sha256:sha(dump),migrations,counts},media};
  await writeFile(join(folder,'manifest.json'),JSON.stringify(manifest,null,2));
  console.log(`Backup written to ${folder}: database ${(dump.length/1024).toFixed(0)} KB, ${media.length} media objects, ${migrations.length} migrations.`);
  console.log('Next: npm run backup:verify restores it into a scratch database to prove it works.');
}finally{await pool.end();store.close();}
