import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,ingestImage} from '@/server/media/service';
import {withContentActor} from '@/server/db/content-context';
import {emptyLesson} from '@/features/authoring/document';
import {createLesson,getLesson,saveLesson,duplicateLesson} from '@/server/authoring/service';
import {renderLesson} from '@/server/render/service';
import {addSource,checkApproval,decide,getReview,reinstate,returnToDraft,reviewQueue,setPublished,submitForReview,withdraw} from '@/server/editorial/service';
import {reviewQuery} from '@/features/editorial/review-query';
import {fullChecklist} from './editorial-helpers';

// Rate-limit keys are unique per run so repeated local runs never share a budget.
const runId=randomUUID();
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'entrello-test'});
const admin=`editor-admin-${randomUUID()}`,moderator=`editor-mod-${randomUUID()}`,parent=`editor-parent-${randomUUID()}`;
let topicId:string,assetId:string;
const lessons:string[]=[];
const checklist={...fullChecklist,noSourcesNeeded:false};

async function lesson(guidance='Use round plates and talk about shapes.',origin:'platform'|'ai'='platform'){
  const doc=emptyLesson(topicId);doc.title='Round things';doc.description=guidance?'Find round things at home.':'';doc.objectives=['Find circles'];doc.tags=['circles'];doc.parentGuidance=guidance;doc.answers=['Plates are circles'];doc.pages=[{assetId,alt:'A circle hunt worksheet'}];
  const created=await createLesson(pool,admin,doc,origin);lessons.push(created.lessonId);return created.revisionId;
}
const version=async(id:string)=>(await getLesson(pool,admin,id)).editVersion;
const history=async(id:string)=>(await getReview(pool,moderator,id)).history;

beforeAll(async()=>{
  for(const id of [admin,moderator,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query("INSERT INTO subject(id,name) VALUES('editorial-test','Editorial test') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('editorial-test',$1,'Circles') RETURNING id",[randomUUID()])).rows[0].id;
  const image=await sharp({create:{width:620,height:877,channels:3,background:'#fff8e6'}}).composite([{input:await sharp({create:{width:300,height:400,channels:3,background:'#2b304b'}}).png().toBuffer(),gravity:'centre'}]).png().toBuffer();
  assetId=(await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'circle.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
});
afterAll(async()=>{
  // Test-owned frozen history is unfrozen by the test owner only, then erased with the accounts.
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,moderator,parent]]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});

describe('editorial review and publication',()=>{
  it('submits only complete saved drafts and locks them while pending',async()=>{
    const incomplete=await lesson('');
    await expect(submitForReview(pool,admin,incomplete,await version(incomplete))).rejects.toThrow(/a summary/);
    const id=await lesson();
    await expect(submitForReview(pool,admin,id,99)).rejects.toMatchObject({status:409});
    const tagged=await getLesson(pool,admin,id);await saveLesson(pool,admin,id,{...tagged.document,tags:[]},tagged.editVersion);
    await expect(submitForReview(pool,admin,id,await version(id))).rejects.toThrow(/at least one tag/);
    await saveLesson(pool,admin,id,tagged.document,await version(id));
    await submitForReview(pool,admin,id,await version(id));
    const snapshot=await getLesson(pool,admin,id);
    expect(snapshot.status).toBe('pending');
    await expect(saveLesson(pool,admin,id,snapshot.document,snapshot.editVersion)).rejects.toMatchObject({status:409});
    await expect(submitForReview(pool,parent,id,snapshot.editVersion)).rejects.toBeDefined();
    await returnToDraft(pool,admin,id);
    expect((await history(id)).map(e=>e.action)).toEqual(['returned','submitted']);
    expect((await reviewQueue(pool,moderator,reviewQuery({sort:'newest'}))).list!.items.some(l=>l.id===id)).toBe(false);
  });
  it('requests changes with a reason the author sees, then approves with checklist, sources and a render',async()=>{
    const id=await lesson();
    await submitForReview(pool,admin,id,await version(id));
    expect((await reviewQueue(pool,moderator,reviewQuery({sort:'newest'}))).list!.items.map(l=>l.id)).toContain(id);
    await expect(decide(pool,moderator,id,{decision:'changes',reason:'',editVersion:await version(id)})).rejects.toThrow(/Explain/);
    await decide(pool,moderator,id,{decision:'changes',reason:'Add a second example to the guidance.',editVersion:await version(id)});
    const returned=await getLesson(pool,admin,id);
    expect(returned.status).toBe('draft');expect(returned.decision).toMatchObject({action:'changes_requested',reason:'Add a second example to the guidance.'});
    await saveLesson(pool,admin,id,{...returned.document,parentGuidance:'Use plates and clocks; find two more circles together.'},returned.editVersion);
    await submitForReview(pool,admin,id,await version(id));
    const reviewVersion=await version(id);
    await expect(checkApproval(pool,moderator,id,{decision:'approve',checklist:{...checklist,print:false},editVersion:reviewVersion})).rejects.toThrow(/checklist/);
    await expect(checkApproval(pool,parent,id,{decision:'approve',checklist,editVersion:reviewVersion})).rejects.toMatchObject({status:403});
    await expect(decide(pool,moderator,id,{decision:'approve',checklist:{...checklist,print:false},editVersion:reviewVersion})).rejects.toThrow(/checklist/);
    await expect(decide(pool,moderator,id,{decision:'approve',checklist,editVersion:reviewVersion})).rejects.toThrow(/source/);
    await expect(addSource(pool,moderator,id,{title:'Atlas',url:'http://insecure.example'})).rejects.toThrow(/https/);
    await addSource(pool,moderator,id,{title:'Primary maths curriculum, shapes',url:'https://example.org/shapes',note:'Circle definition'});
    await expect(decide(pool,moderator,id,{decision:'approve',checklist,editVersion:reviewVersion-1,publish:true})).rejects.toMatchObject({status:409});
    await renderLesson(pool,store,moderator,id,'pdf',`test-moderator-${runId}`);
    await decide(pool,moderator,id,{decision:'approve',checklist,publish:true,editVersion:reviewVersion});
    const approved=await getReview(pool,moderator,id);
    expect(approved.revision).toMatchObject({status:'approved',visibility:'public'});
    expect(approved.history[0]).toMatchObject({action:'approved',to_visibility:'public',self_review:false});
    expect(approved.history[0].sources).toEqual([{title:'Primary maths curriculum, shapes',url:'https://example.org/shapes',note:'Circle definition'}]);
    expect(approved.history[0].checklist.facts).toBe(true);
    await expect(addSource(pool,moderator,id,{title:'Too late'})).rejects.toMatchObject({status:409});
    expect((await renderLesson(pool,store,null,id,'pdf',`test-anonymous-${runId}`)).mimeType).toBe('application/pdf');
    const next=await duplicateLesson(pool,admin,id);
    expect((await getReview(pool,admin,next.revisionId)).sources.map(s=>s.title)).toEqual(['Primary maths curriculum, shapes']);
  });
  it('unpublishes with a reason, withdraws with a category and lets only admins reinstate',async()=>{
    const id=await lesson();
    await submitForReview(pool,admin,id,await version(id));
    await decide(pool,moderator,id,{decision:'approve',checklist:{...checklist,noSourcesNeeded:true},editVersion:await version(id)});
    expect((await getReview(pool,moderator,id)).revision.visibility).toBe('private');
    await expect(renderLesson(pool,store,null,id,'pdf',`test-anonymous-${runId}`)).rejects.toMatchObject({status:404});
    await setPublished(pool,moderator,id,true,'');
    expect((await renderLesson(pool,store,null,id,'preview-1',`test-anonymous-${runId}`)).mimeType).toBe('image/webp');
    await expect(setPublished(pool,moderator,id,false,'')).rejects.toThrow(/Explain/);
    await setPublished(pool,moderator,id,false,'Retired from the catalogue for a seasonal refresh.');
    await setPublished(pool,moderator,id,true,'');
    await expect(withdraw(pool,moderator,id,'nonsense','Something is wrong here.')).rejects.toThrow(/Choose why/);
    await withdraw(pool,moderator,id,'factual','The count on page 1 is wrong.');
    await expect(renderLesson(pool,store,null,id,'pdf',`test-anonymous-${runId}`)).rejects.toMatchObject({status:404});
    await expect(reinstate(pool,moderator,id,'Checked again and it is correct.')).rejects.toMatchObject({status:403});
    await reinstate(pool,admin,id,'Checked again and it is correct.');
    expect((await history(id)).map(e=>[e.action,e.category])).toEqual([['reinstated',''],['withdrawn','factual'],['published',''],['unpublished',''],['published',''],['approved',''],['submitted','']]);
    expect((await renderLesson(pool,store,null,id,'pdf',`test-anonymous-${runId}`)).mimeType).toBe('application/pdf');
  });
  it('rejects for good, records self-review and requires the AI check for AI drafts',async()=>{
    const rejected=await lesson();
    await submitForReview(pool,admin,rejected,await version(rejected));
    await decide(pool,moderator,rejected,{decision:'reject',reason:'Duplicates an existing lesson.',editVersion:await version(rejected)});
    await expect(submitForReview(pool,admin,rejected,await version(rejected))).rejects.toMatchObject({status:409});
    await expect(withContentActor(pool,admin,client=>client.query("UPDATE lesson_revision SET status='pending' WHERE id=$1",[rejected]))).rejects.toMatchObject({code:'23514'});
    const ai=await lesson(undefined,'ai');
    await submitForReview(pool,admin,ai,await version(ai));
    await expect(decide(pool,admin,ai,{decision:'approve',checklist:{...checklist,aiChecked:false,noSourcesNeeded:true},editVersion:await version(ai)})).rejects.toThrow(/checklist/);
    await decide(pool,admin,ai,{decision:'approve',checklist:{...checklist,noSourcesNeeded:true},editVersion:await version(ai)});
    expect((await history(ai))[0]).toMatchObject({action:'approved',self_review:true});
  });
  it('records a self-reviewer asking for changes as a change request, not an author return',async()=>{
    const id=await lesson();
    await submitForReview(pool,admin,id,await version(id));
    await decide(pool,admin,id,{decision:'changes',reason:'Tighten the guidance before approval.',editVersion:await version(id)});
    expect((await getLesson(pool,admin,id)).decision).toMatchObject({action:'changes_requested',reason:'Tighten the guidance before approval.'});
  });
  it('enforces the rules for direct SQL and keeps history append-only and reviewer-only',async()=>{
    const id=await lesson();
    await expect(withContentActor(pool,admin,client=>client.query("UPDATE lesson_revision SET status='approved' WHERE id=$1",[id]))).rejects.toMatchObject({code:'23514'});
    await expect(withContentActor(pool,admin,client=>client.query("UPDATE lesson_revision SET visibility='public' WHERE id=$1",[id]))).rejects.toMatchObject({code:'23514'});
    await expect(withContentActor(pool,admin,client=>client.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,status) SELECT lesson_id,9,'x',3,5,'approved' FROM lesson_revision WHERE id=$1",[id]))).rejects.toMatchObject({code:'23514'});
    const parentLesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[parent,topicId])).rows[0].id;
    const parentRevision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max) VALUES($1,1,'Mine',3,5) RETURNING id",[parentLesson])).rows[0].id;
    await expect(withContentActor(pool,parent,client=>client.query("UPDATE lesson_revision SET visibility='public' WHERE id=$1",[parentRevision]))).rejects.toMatchObject({code:'42501'});
    await expect(decide(pool,parent,parentRevision,{decision:'approve',checklist})).rejects.toMatchObject({status:403});
    await expect(reviewQueue(pool,parent)).rejects.toMatchObject({status:403});
    await expect(getReview(pool,parent,id)).rejects.toMatchObject({status:404});
    expect((await withContentActor(pool,parent,client=>client.query('SELECT * FROM editorial_event'))).rows.every(e=>e.lesson_id===parentLesson)).toBe(true);
    const event=(await owner.query('SELECT id FROM editorial_event LIMIT 1')).rows[0].id;
    await expect(owner.query("UPDATE editorial_event SET reason='rewritten' WHERE id=$1",[event])).rejects.toMatchObject({code:'42501'});
    await expect(owner.query('DELETE FROM editorial_event WHERE id=$1',[event])).rejects.toMatchObject({code:'42501'});
    await owner.query('DELETE FROM lesson WHERE id=$1',[parentLesson]);
  });
});

describe('review page lists',()=>{
  it('searches and filters each list, and shows decisions with their details',async()=>{
    const waiting=await lesson(),published=await lesson(),kept=await lesson();
    for(const id of [waiting,published,kept]) await submitForReview(pool,admin,id,await version(id));
    await decide(pool,moderator,published,{decision:'approve',checklist:{...checklist,noSourcesNeeded:true},publish:true,editVersion:await version(published)});
    await decide(pool,moderator,kept,{decision:'approve',checklist:{...checklist,noSourcesNeeded:true},editVersion:await version(kept)});
    const ours=(input:Record<string,string>)=>reviewQueue(pool,moderator,reviewQuery({subject:'editorial-test',sort:'newest',...input}));
    const ids=async(input:Record<string,string>)=>(await ours(input)).list!.items.map(item=>item.id);
    const overview=await ours({});
    expect(overview.list!.items.map(item=>item.id)).toContain(waiting);
    expect(overview.list!.items.map(item=>item.id)).not.toContain(published);
    expect(overview.list!.items.find(item=>item.id===waiting)).toMatchObject({pages:1,isAuthor:false,subject:'Editorial test'});
    expect(overview.list!.items.find(item=>item.id===waiting)!.image).toMatch(/^\/api\/media\/.+signature=/);
    expect(overview.counts.waiting).toBeGreaterThanOrEqual(1);
    expect(overview.panels!.published.items.length).toBeLessThanOrEqual(10);
    expect(overview.decisions!.items.length).toBeLessThanOrEqual(10);
    expect(await ids({view:'published'})).toContain(published);
    expect(await ids({view:'private'})).toEqual(expect.arrayContaining([kept]));
    expect(await ids({view:'private'})).not.toContain(published);
    expect(await ids({made:'ai'})).not.toContain(waiting);
    expect(await ids({made:'team',q:'round'})).toContain(waiting);
    expect((await ours({q:'nothing-is-called-this'})).list!.total).toBe(0);
    // Wildcards in a search are plain text.
    expect((await ours({q:'%'})).list!.total).toBe(0);
    const decisions=(await reviewQueue(pool,moderator,reviewQuery({view:'decisions',by:'me',action:'approved'}))).decisions!;
    const approval=decisions.items.find(item=>item.revisionId===published)!;
    expect(approval).toMatchObject({byMe:true,actorName:null,action:'approved',toVisibility:'public'});
    expect(approval.checklist).toMatchObject({facts:true,noSourcesNeeded:true});
    expect(decisions.items.every(item=>item.action==='approved')).toBe(true);
    // Authors' own steps are not decisions.
    expect((await reviewQueue(pool,admin,reviewQuery({view:'decisions'}))).decisions!.items.some(item=>item.action==='submitted')).toBe(false);
    // Admins see who decided.
    const named=(await reviewQueue(pool,admin,reviewQuery({view:'decisions',q:'Round things'}))).decisions!.items.find(item=>item.revisionId===kept)!;
    expect(named).toMatchObject({byMe:false,actorName:moderator});
  });
});
