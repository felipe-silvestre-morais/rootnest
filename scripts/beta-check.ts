// Beta readiness check (Spec 15). Prints ✓ pass, ! warning, ✗ failure; exits 1 on any failure.
//   npm run beta:check [-- --render]   --render also renders every published lesson PDF
import {readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {readStorageConfig} from '../src/config/storage';
import {catalogueCoverage,coverageGaps} from '../src/server/beta/coverage';
import {renderLesson} from '../src/server/render/service';
import {readSiteAddress,searchIndexing,childProfilesEnabled} from '../src/config/site';
import {readAuthConfig} from '../src/config/auth';
import {latestBackup} from './lib/backup-manifest';

const production=(process.env.APP_ENV??process.env.NODE_ENV)==='production';
const results:{level:'pass'|'warn'|'fail';text:string}[]=[];
const pass=(text:string)=>results.push({level:'pass',text}),warn=(text:string)=>results.push({level:'warn',text}),fail=(text:string)=>results.push({level:'fail',text});
// Deployment settings are failures in production and reminders everywhere else.
const deployment=(ok:boolean,good:string,bad:string)=>ok?pass(good):production?fail(bad):warn(`${bad} (needed before launch)`);
const owner=createPool({...process.env,DATABASE_URL:process.env.MIGRATION_DATABASE_URL}),runtime=createPool(process.env),store=createObjectStore();

async function database(){
  const files=(await readdir(resolve('migrations'))).filter(name=>/^\d+_.+\.sql$/.test(name)).sort();
  const applied=new Set((await owner.query('SELECT name FROM rootnest_migration')).rows.map(row=>row.name));
  const missing=files.filter(name=>!applied.has(name));
  if(missing.length)fail(`Migrations not applied: ${missing.join(', ')}. Run npm run db:migrate.`);else pass(`All ${files.length} migrations applied.`);
  const unprotected=(await owner.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity
    AND (has_table_privilege('rootnest_content',c.oid,'SELECT') OR has_table_privilege('rootnest_content',c.oid,'INSERT') OR has_table_privilege('rootnest_content',c.oid,'UPDATE') OR has_table_privilege('rootnest_content',c.oid,'DELETE')) ORDER BY 1`)).rows.map(row=>row.relname);
  if(unprotected.length)fail(`Content tables without row-level security: ${unprotected.join(', ')}.`);else pass('Row-level security protects every table the content role can reach.');
  const role=(await owner.query("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname='rootnest_content'")).rows[0];
  if(!role||role.rolsuper||role.rolbypassrls)fail('The rootnest_content role must exist without superuser or BYPASSRLS.');else pass('The content role cannot bypass row-level security.');
  const app=(await runtime.query("SELECT current_user AS name,r.rolsuper,r.rolbypassrls,(SELECT count(*)::int FROM pg_tables WHERE schemaname='public' AND tableowner=current_user) AS owned FROM pg_roles r WHERE r.rolname=current_user")).rows[0];
  if(app.rolsuper||app.rolbypassrls||app.owned>0)fail(`The app connects as ${app.name}, which is a superuser, bypasses RLS or owns tables.`);else pass(`The app connects as ${app.name}, an unprivileged role.`);
}
async function storage(){
  try{await store.check();pass('Private storage is reachable with server credentials.');}catch{fail('Private storage is not reachable. Check the bucket, endpoint and credentials.');return;}
  const key=(await owner.query("SELECT original_key FROM media_asset WHERE state='ready' ORDER BY created_at LIMIT 1")).rows[0]?.original_key;
  if(!key){warn('No stored media yet, so anonymous access could not be tested.');return;}
  const config=readStorageConfig(),url=config.endpoint?`${config.endpoint}/${config.bucket}/${key}`:`https://${config.bucket}.s3.${config.region}.amazonaws.com/${key}`;
  try{const response=await fetch(url,{redirect:'manual'});if(response.status===200)fail('Stored media can be downloaded without credentials. Make the bucket private.');else pass(`Anonymous media requests are refused (HTTP ${response.status}).`);}
  catch{warn('Could not reach storage anonymously to confirm it is private.');}
}
async function catalogue(render:boolean){
  const coverage=await catalogueCoverage(runtime),gaps=coverageGaps(coverage);
  if(gaps.length)for(const gap of gaps)fail(`Coverage: ${gap}`);else pass(`Coverage: ${coverage.lessons} lessons and ${coverage.paths} paths; every age 3–13 has enough lessons and a path; ${coverage.playBasedEarlyYears} play-based lessons for ages 3–5.`);
  const held=(await owner.query("SELECT (SELECT count(*)::int FROM resource_review WHERE state='held') AS held,(SELECT count(*)::int FROM content_report WHERE status='open') AS open")).rows[0];
  if(held.held||held.open)warn(`Moderation: ${held.open} open reports and ${held.held} held comments at /admin/moderation.`);else pass('Moderation queue is empty.');
  if(!render)return;
  const revisions=(await owner.query("SELECT DISTINCT ON(lesson_id) id,title FROM lesson_revision WHERE status='approved' AND visibility='public' ORDER BY lesson_id,revision_number DESC")).rows;
  const broken:string[]=[],started=Date.now();
  for(const revision of revisions){try{await renderLesson(runtime,store,null,revision.id,'pdf','beta-check');}catch{broken.push(revision.title);}}
  if(broken.length)fail(`These lessons did not render as PDFs: ${broken.join('; ')}.`);else pass(`All ${revisions.length} published lesson PDFs render (${((Date.now()-started)/1000).toFixed(1)} s).`);
}
async function settings(){
  const env=process.env,site=readSiteAddress(env);
  deployment(!!env.APP_URL?.startsWith('https://'),'APP_URL uses https.','APP_URL is not an https address');
  deployment(!!env.SITE_ADDRESS,`Watermarks print ${site.address}.`,`SITE_ADDRESS is not set; watermarks print ${site.address}`);
  deployment(!!env.AUTH_TRUSTED_IP_HEADER,'Client addresses come from a trusted proxy header for rate limits.','AUTH_TRUSTED_IP_HEADER is not set, so visitors share rate limits');
  deployment(!!env.SMTP_HOST&&!['127.0.0.1','localhost'].includes(env.SMTP_HOST)&&!!env.SMTP_USER,'Email is sent through an authenticated SMTP provider.','Email still goes to the local Mailpit inbox');
  deployment(env.DATABASE_SSL_MODE==='verify-full','Database connections verify TLS certificates.','DATABASE_SSL_MODE is not verify-full');
  deployment(!env.S3_ENDPOINT||env.S3_ENDPOINT.startsWith('https://'),'Storage uses https.','Storage endpoint is not https');
  if(env.AI_PROVIDER==='fake'&&env.AI_PILOT_ENABLED==='true')(production?fail:warn)('The AI pilot uses the offline fake provider.');
  const indexed=searchIndexing(env);
  if(production&&!indexed)warn('Search indexing is off (SEARCH_INDEXING). Turn it on when the beta is public.');else pass(indexed?'Search engines may index public pages.':'Search engines are asked not to index this site.');
  if(childProfilesEnabled(env))pass(production?'Child profiles are on. Check the privacy notice covers them.':'Child profiles are on for local development.');else warn('Child profiles are off (CHILD_PROFILES_ENABLED). Turn them on once the privacy notice covers child data.');
  if(readAuthConfig(env).publicRegistration)pass(production?'Public sign-up is open.':'Sign-up is open for local development.');else warn('Public sign-up is closed (AUTH_PUBLIC_REGISTRATION). Open it when beta parents are invited.');
}
async function backups(){
  const found=await latestBackup(resolve(process.env.BACKUP_DIR??'backups'));
  if(!found){(production?fail:warn)('No backup found. Run npm run backup, then npm run backup:verify.');return;}
  const hours=(Date.now()-Date.parse(found.manifest.createdAt))/3600000;
  if(hours>26)(production?fail:warn)(`The latest backup is ${Math.round(hours)} hours old.`);else pass(`Latest backup is ${hours<1?'under an hour':`${Math.round(hours)} hours`} old (${found.manifest.media.length} media objects).`);
}

try{
  await database();await storage();await catalogue(process.argv.includes('--render'));await settings();await backups();
}catch(error){fail(`The check stopped early: ${error instanceof Error?error.message:'unknown error'}`);}
finally{await owner.end();await runtime.end();store.close();}
const symbol={pass:'✓',warn:'!',fail:'✗'};
for(const result of results)console.log(`${symbol[result.level]} ${result.text}`);
const failures=results.filter(result=>result.level==='fail').length,warnings=results.filter(result=>result.level==='warn').length;
console.log(`\n${failures?`${failures} failure${failures>1?'s':''}`:'No failures'}, ${warnings} warning${warnings===1?'':'s'}.`);
if(failures)process.exitCode=1;
