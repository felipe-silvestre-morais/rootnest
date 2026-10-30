// Proves the latest backup restores: checks every checksum, restores the dump into a scratch
// database on the same server, compares row counts and migrations, then drops the scratch copy.
// It never touches the live database. npm run backup:verify [-- --dir=path]
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createPool} from '../src/server/db/connection';
import {pgTool} from './lib/postgres-tools';
import {latestBackup} from './lib/backup-manifest';

const databaseUrl=process.env.MIGRATION_DATABASE_URL??'';
if(!databaseUrl)throw new Error('Set MIGRATION_DATABASE_URL to the database owner connection.');
const root=resolve(process.argv.find(arg=>arg.startsWith('--dir='))?.slice(6)??process.env.BACKUP_DIR??'backups');
const found=await latestBackup(root);
if(!found)throw new Error(`No complete backup found in ${root}. Run npm run backup first.`);
const {folder,manifest}=found,problems:string[]=[];
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const dump=await readFile(join(folder,manifest.database.file));
if(sha(dump)!==manifest.database.sha256)problems.push('The database dump does not match its checksum.');
for(const item of manifest.media){
  const bytes=await readFile(join(folder,'media',...item.key.split('/'))).catch(()=>null);
  if(!bytes||sha(bytes)!==item.sha256)problems.push(`Media object ${item.key} is missing or changed.`);
}
const scratch='rootnest_restore_drill',url=new URL(databaseUrl);url.pathname=`/${scratch}`;
const admin=createPool({...process.env,DATABASE_URL:databaseUrl});
try{
  await admin.query(`DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${scratch}`);
  await pgTool('pg_restore',url.toString(),['--exit-on-error','--no-password'],{input:join(folder,manifest.database.file)});
  const restored=createPool({...process.env,DATABASE_URL:url.toString()});
  try{
    for(const [table,expected] of Object.entries(manifest.database.counts)){
      const n=(await restored.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
      if(n!==expected)problems.push(`${table}: ${n} rows restored, ${expected} expected.`);
    }
    const migrations=(await restored.query('SELECT name FROM rootnest_migration ORDER BY name')).rows.map(row=>row.name);
    if(JSON.stringify(migrations)!==JSON.stringify(manifest.database.migrations))problems.push('Restored migrations differ from the backup manifest.');
    const unprotected=(await restored.query("SELECT string_agg(c.relname,', ') AS names FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity AND has_table_privilege('rootnest_content',c.oid,'SELECT')")).rows[0].names;
    if(unprotected)problems.push(`Row-level security is missing after restore on: ${unprotected}.`);
  }finally{await restored.end();}
}finally{
  await admin.query(`DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)`).catch(()=>{});
  await admin.end();
}
if(problems.length){console.error(`Restore drill FAILED for ${folder}:\n- ${problems.join('\n- ')}`);process.exitCode=1;}
else console.log(`Restore drill passed for ${folder}: ${Object.keys(manifest.database.counts).length} tables match, ${manifest.media.length} media objects verified, ${manifest.database.migrations.length} migrations restored. The scratch database was removed.`);
