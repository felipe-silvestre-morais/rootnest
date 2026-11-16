// Seeds a reviewed, published beta catalogue into the LOCAL development services (Spec 15).
//   npm run db:seed:catalogue                 add whatever is missing, then warm page-1 previews
//   npm run db:seed:catalogue -- --no-render  skip preview warming
//   npm run db:seed:catalogue -- --reset      remove everything this script created
// Everything goes through the same services and database rules as Lesson Studio and editorial review.
import {createPool} from '../src/server/db/connection';
import {createObjectStore} from '../src/server/media/store';
import {cleanupMedia,ingestImage} from '../src/server/media/service';
import {createLesson} from '../src/server/authoring/service';
import {addSource,decide,submitForReview} from '../src/server/editorial/service';
import {createPath,decidePath} from '../src/server/paths/service';
import {reportContent,saveReview} from '../src/server/community/service';
import {renderLesson} from '../src/server/render/service';
import {catalogueCoverage,coverageGaps} from '../src/server/beta/coverage';
import {ContentError} from '../src/features/authoring/document';
import {lessons,paths,ratingComments,subjectNames,topics,lessonTags} from './catalogue/beta-catalogue';
import {placeholderAlt,placeholderPng} from './catalogue/placeholder-page';

if(process.env.APP_ENV!=='development')throw new Error('The beta catalogue seed is development-only.');
const ownerUrl=new URL(process.env.MIGRATION_DATABASE_URL??'');
if(!['localhost','127.0.0.1'].includes(ownerUrl.hostname))throw new Error('The beta catalogue seed requires a local database.');
const args=new Set(process.argv.slice(2));
const owner=createPool({...process.env,DATABASE_URL:ownerUrl.toString()}),pool=createPool(process.env),store=createObjectStore();
const editor='seed-editorial',parents=Array.from({length:6},(_,i)=>`seed-parent-${i+1}`);
const PLACEHOLDER='entrello-placeholder-page.png';
const checklist={facts:true,ageFit:true,content:true,safety:true,rights:true,print:true,guidance:true,accessibility:true,noSourcesNeeded:true};
const log=(message:string)=>console.log(message);

async function reset(){
  const lessonIds=(await owner.query('SELECT id FROM lesson WHERE owner_id=$1',[editor])).rows.map(row=>row.id);
  const pathIds=(await owner.query('SELECT id FROM learning_path WHERE owner_id=$1',[editor])).rows.map(row=>row.id);
  await owner.query('DELETE FROM saved_path WHERE path_id=ANY($1)',[pathIds]);
  await owner.query('DELETE FROM saved_lesson WHERE lesson_id=ANY($1)',[lessonIds]);
  // Plans and parents' own paths may pin seeded lessons and paths (Specs 16–17).
  const planned=await owner.query('DELETE FROM curriculum_entry WHERE lesson_id=ANY($1) OR path_id=ANY($2) OR path_revision_id IN (SELECT r.id FROM path_revision r JOIN path_item i ON i.path_revision_id=r.id WHERE i.lesson_id=ANY($1))',[lessonIds,pathIds]);
  const own=await owner.query("DELETE FROM learning_path p WHERE p.kind='parent' AND EXISTS(SELECT FROM path_revision r JOIN path_item i ON i.path_revision_id=r.id WHERE r.path_id=p.id AND i.lesson_id=ANY($1))",[lessonIds]);
  if(planned.rowCount||own.rowCount)log(`Also removed ${planned.rowCount} plan entries and ${own.rowCount} parent paths that used seeded lessons.`);
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{
    await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=ANY($1)",[pathIds]);
    await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);
  }finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  await owner.query('DELETE FROM learning_path WHERE id=ANY($1)',[pathIds]);
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[editor,...parents]]);
  await cleanupMedia(pool,store);
  log(`Removed ${lessonIds.length} seeded lessons, ${pathIds.length} paths, their ratings, reports and saves, and the seed accounts.`);
}

async function accounts(){
  await owner.query(`INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,'Entrello editorial team','editorial@entrello.test',true) ON CONFLICT DO NOTHING`,[editor]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[editor]);
  for(const [index,id] of parents.entries())await owner.query(`INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$2,$3,true) ON CONFLICT DO NOTHING`,[id,`Beta parent ${index+1}`,`${id}@entrello.test`]);
}
async function catalogueTopics(){
  const ids=new Map<string,string>();
  for(const [subject,list] of Object.entries(topics)){
    await owner.query('INSERT INTO subject(id,name,icon) VALUES($1,$2,$1) ON CONFLICT(id) DO NOTHING',[subject,subjectNames[subject as keyof typeof subjectNames]]);
    for(const [slug,title] of Object.entries(list))ids.set(`${subject}/${slug}`,(await owner.query('INSERT INTO topic(subject_id,slug,title) VALUES($1,$2,$3) ON CONFLICT(subject_id,slug) DO UPDATE SET title=EXCLUDED.title RETURNING id',[subject,slug,title])).rows[0].id);
  }
  return ids;
}
async function placeholder(){
  const existing=(await owner.query("SELECT id FROM media_asset WHERE owner_id=$1 AND filename=$2 AND state='ready' ORDER BY created_at LIMIT 1",[editor,PLACEHOLDER])).rows[0];
  if(existing)return existing.id as string;
  return (await ingestImage(pool,store,editor,await placeholderPng(),{contentType:'image/png',name:PLACEHOLDER,origin:'human',rights:'Generic placeholder created by Entrello for local beta testing',licence:'Original work'})).id;
}
async function publishLessons(topicIds:Map<string,string>,asset:string){
  const revisions=new Map<string,{lessonId:string;revisionId:string}>();let created=0;
  const editVersion=async(id:string)=>(await owner.query('SELECT edit_version,status FROM lesson_revision WHERE id=$1',[id])).rows[0] as {edit_version:number;status:string};
  for(const lesson of lessons){
    const found=(await owner.query(`SELECT r.id,r.lesson_id,r.status FROM lesson l JOIN lesson_revision r ON r.lesson_id=l.id WHERE l.owner_id=$1 AND r.title=$2 ORDER BY r.revision_number DESC LIMIT 1`,[editor,lesson.title])).rows[0];
    let revisionId=found?.id as string|undefined,lessonId=found?.lesson_id as string|undefined;
    if(!revisionId){
      const result=await createLesson(pool,editor,{tags:lessonTags(lesson),title:lesson.title,description:lesson.description,topicId:topicIds.get(`${lesson.subject}/${lesson.topic}`)!,ageMin:lesson.ages[0],ageMax:lesson.ages[1],difficulty:lesson.difficulty,minutes:lesson.minutes,activityType:lesson.type,
        objectives:lesson.objectives,prerequisites:lesson.prerequisites??[],parentGuidance:lesson.guidance,answers:lesson.answers,pages:Array.from({length:lesson.pages??1},()=>({assetId:asset,alt:placeholderAlt(lesson.title)}))});
      revisionId=result.revisionId;lessonId=result.lessonId;created++;
    }
    let state=await editVersion(revisionId);
    if(state.status==='draft'){
      if(lesson.source)await addSource(pool,editor,revisionId,lesson.source);
      await submitForReview(pool,editor,revisionId,state.edit_version);state=await editVersion(revisionId);
    }
    if(state.status==='pending')await decide(pool,editor,revisionId,{decision:'approve',checklist,publish:true,editVersion:state.edit_version,reason:'Seeded beta lesson; placeholder artwork to be replaced.'});
    revisions.set(lesson.key,{lessonId:lessonId!,revisionId});
  }
  log(`Lessons: ${created} created, ${lessons.length-created} already present, all published.`);
  return revisions;
}
async function publishPaths(revisions:Map<string,{lessonId:string;revisionId:string}>){
  const result=new Map<string,{pathId:string;revisionId:string}>();let created=0;
  for(const path of paths){
    const found=(await owner.query(`SELECT r.id,r.path_id,r.status,r.visibility FROM learning_path p JOIN path_revision r ON r.path_id=p.id WHERE p.owner_id=$1 AND r.title=$2 ORDER BY r.revision_number DESC LIMIT 1`,[editor,path.title])).rows[0];
    let pathId=found?.path_id as string|undefined,revisionId=found?.id as string|undefined;
    if(!revisionId){
      const made=await createPath(pool,editor,{title:path.title,description:path.description,subjectId:path.subject,ageMin:path.ages[0],ageMax:path.ages[1],goal:path.goal,prerequisites:path.prerequisites,tags:[...new Set(path.lessons.flatMap(key=>lessonTags(lessons.find(item=>item.key===key)!)))].slice(0,6),revisionIds:path.lessons.map(key=>revisions.get(key)!.revisionId)});
      pathId=made.pathId;revisionId=made.revisionId;created++;
    }
    if(!found||found.status==='draft')await decidePath(pool,editor,revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
    result.set(path.key,{pathId:pathId!,revisionId});
  }
  log(`Paths: ${created} created, ${paths.length-created} already present, all published.`);
  return result;
}
// Deterministic fixture feedback: most resources get a few ratings, some get none.
async function feedback(revisions:Map<string,{lessonId:string;revisionId:string}>,pathRevisions:Map<string,{pathId:string;revisionId:string}>){
  const stars=[5,4,5,3,5,4,2,5,4,5];let saved=0;
  for(const [index,lesson] of lessons.entries()){
    const count=(index*7+3)%5,target=revisions.get(lesson.key)!;
    for(let k=0;k<count;k++){await saveReview(pool,parents[(index+k)%parents.length],{kind:'lesson',id:target.lessonId,revisionId:target.revisionId,rating:stars[(index+k*3)%stars.length],comment:ratingComments[(index+k)%ratingComments.length]});saved++;}
  }
  for(const [index,path] of paths.entries()){
    if(index%3===2)continue;const target=pathRevisions.get(path.key)!;
    for(let k=0;k<2;k++){await saveReview(pool,parents[(index+k+2)%parents.length],{kind:'path',id:target.pathId,revisionId:target.revisionId,rating:stars[(index+k)%stars.length],comment:k===0?'We followed it over a week. Lovely order.':''});saved++;}
  }
  // One comment the database holds for a moderator (it contains a link).
  const first=revisions.get(lessons[0].key)!;
  await saveReview(pool,parents[5],{kind:'lesson',id:first.lessonId,revisionId:first.revisionId,rating:4,comment:'Fun! We found more ideas at www.example.com'});
  const quietly=async(work:Promise<unknown>)=>{try{await work;}catch(error){if(!(error instanceof ContentError&&error.status===409))throw error;}};
  const time=revisions.get('quarter-hour-time')!;
  await quietly(reportContent(pool,parents[1],{target:'lesson',id:time.lessonId,revisionId:time.revisionId,category:'print',details:'The clock hands printed very faintly in black and white.'}));
  const review=(await owner.query("SELECT id FROM resource_review WHERE lesson_id=ANY($1) AND state='visible' AND comment<>'' AND user_id=$2 ORDER BY created_at,id LIMIT 1",[[...revisions.values()].map(item=>item.lessonId),parents[0]])).rows[0];
  if(review)await quietly(reportContent(pool,parents[2],{target:'review',id:review.id,category:'other',details:'This comment does not seem to be about the lesson.'}));
  log(`Feedback: ${saved+1} ratings saved (one comment held for moderation) and two open reports.`);
}
async function warm(revisions:Map<string,{lessonId:string;revisionId:string}>){
  const queue=[...revisions.values()];let done=0;
  await Promise.all([0,1].map(async()=>{for(let next=queue.shift();next;next=queue.shift()){await renderLesson(pool,store,null,next.revisionId,'preview-1','seed-catalogue');done++;}}));
  log(`Previews: ${done} page-1 previews ready.`);
}

try{
  if(args.has('--reset'))await reset();
  else{
    await accounts();
    const topicIds=await catalogueTopics(),asset=await placeholder();
    const revisions=await publishLessons(topicIds,asset),pathRevisions=await publishPaths(revisions);
    await feedback(revisions,pathRevisions);
    if(!args.has('--no-render'))await warm(revisions);
    const coverage=await catalogueCoverage(pool),gaps=coverageGaps(coverage);
    log(`Catalogue: ${coverage.lessons} published lessons and ${coverage.paths} paths. Per age: ${coverage.ages.map(a=>`${a.age}:${a.lessons}/${a.paths}`).join(' ')} (lessons/paths).`);
    log(gaps.length?`Coverage gaps:\n- ${gaps.join('\n- ')}`:'Every age from 3 to 13 has enough lessons and at least one path.');
    log('Sign in with your own account; make it an admin with: npm run account:role -- you@example.com admin');
  }
}finally{await owner.end();await pool.end();store.close();}
