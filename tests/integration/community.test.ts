import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {imagePageForTest,approveForTest,withdrawForTest} from './editorial-helpers';
import {communityFor,moderateReview,moderationQueue,removeReview,reportContent,resolveReport,saveReview} from '@/server/community/service';
import {createPath,decidePath} from '@/server/paths/service';
import {saveResource} from '@/server/library/service';
import {setPublished} from '@/server/editorial/service';
import {recordFunnel,funnelTotals} from '@/server/beta/funnel';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const run=randomUUID().slice(0,8),admin=`community-admin-${run}`,moderator=`community-mod-${run}`,alice=`community-a-${run}`,bob=`community-b-${run}`,carol=`community-c-${run}`,subject=`community-${run}`;
const lessons:{lessonId:string;revisionId:string}[]=[];let topic:string,path:{pathId:string;revisionId:string};
const review=(user:string,rating:number,comment='',index=0)=>saveReview(pool,user,{kind:'lesson',id:lessons[index].lessonId,revisionId:lessons[index].revisionId,rating,comment});

beforeAll(async()=>{
  for(const id of [admin,moderator,alice,bob,carol])await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'stars','Stars') RETURNING id",[subject])).rows[0].id;
  for(let index=0;index<3;index++){
    const lessonId=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;
    const revisionId=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives,parent_guidance) VALUES($1,1,$2,5,9,$3,'Talk about it') RETURNING id",[lessonId,`Rated lesson ${index}`,JSON.stringify(['Notice stars'])])).rows[0].id;
    const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revisionId,admin);await client.query('COMMIT');}finally{client.release();}
    if(index<2)await withContentActor(pool,admin,client=>approveForTest(client,revisionId));
    lessons.push({lessonId,revisionId});
  }
  path=await createPath(pool,admin,{title:'A rated path',description:'',subjectId:subject,ageMin:5,ageMax:9,goal:'Notice stars',tags:['stars'],prerequisites:[],revisionIds:[lessons[0].revisionId]});
  await decidePath(pool,admin,path.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
});
afterAll(async()=>{
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=$1",[path?.pathId]);await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons.map(item=>item.lessonId)]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  if(path)await owner.query('DELETE FROM learning_path WHERE id=$1',[path.pathId]);
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessons.map(item=>item.lessonId)]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,moderator,alice,bob,carol]]);
  if(topic)await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);
  await pool.end();await owner.end();
});

describe('ratings and reviews',()=>{
  it('keeps one rating per parent, summarises it and lets them change or remove it',async()=>{
    await review(alice,5,'We loved the star chart.');await review(bob,3);
    await Promise.all([review(carol,4),review(carol,2)]);
    const community=await communityFor(pool,null,'lesson',lessons[0].lessonId);
    expect(community.summary.total).toBe(3);
    expect(community.summary.stars.reduce((a,b)=>a+b,0)).toBe(3);
    expect(community.reviews.map(item=>item.comment)).toEqual(['We loved the star chart.']);
    expect(JSON.stringify(community)).not.toContain(alice);
    await review(bob,4,'Better the second time.');
    const mine=await communityFor(pool,bob,'lesson',lessons[0].lessonId);
    expect(mine.mine).toMatchObject({rating:4,comment:'Better the second time.',state:'visible'});
    expect(mine.summary.total).toBe(3);
    await removeReview(pool,carol,'lesson',lessons[0].lessonId);
    expect((await communityFor(pool,null,'lesson',lessons[0].lessonId)).summary.total).toBe(2);
  });
  it('refuses self-rating, drafts, invented revisions and another account’s rows',async()=>{
    await expect(review(admin,5)).rejects.toMatchObject({status:403});
    await expect(review(alice,5,'',2)).rejects.toMatchObject({status:404});
    await expect(saveReview(pool,alice,{kind:'lesson',id:lessons[0].lessonId,revisionId:lessons[1].revisionId,rating:5})).rejects.toMatchObject({status:404});
    await expect(saveReview(pool,alice,{kind:'lesson',id:lessons[0].lessonId,revisionId:lessons[0].revisionId,rating:6})).rejects.toMatchObject({status:400});
    await expect(withContentActor(pool,bob,client=>client.query("INSERT INTO resource_review(user_id,lesson_id,revision_id,rating) VALUES($1,$2,$3,5)",[alice,lessons[1].lessonId,lessons[1].revisionId]))).rejects.toMatchObject({code:'42501'});
    const changed=await withContentActor(pool,bob,client=>client.query("UPDATE resource_review SET rating=1 WHERE user_id=$1",[alice]));
    expect(changed.rowCount).toBe(0);
    await expect(withContentActor(pool,alice,client=>client.query("UPDATE resource_review SET state='visible',moderation_note='' WHERE user_id=$1 AND lesson_id=$2",[alice,lessons[0].lessonId]).then(()=>client.query("UPDATE resource_review SET state='hidden',moderation_note='Hiding myself' WHERE user_id=$1 AND lesson_id=$2",[alice,lessons[0].lessonId])))).rejects.toMatchObject({code:'42501'});
  });
  it('holds comments with links or contact details; counts their stars but shows them only to the author',async()=>{
    const result=await review(alice,4,'Find more at www.example.com or call 07700 900123',1);
    expect(result.state).toBe('held');
    const public_=await communityFor(pool,null,'lesson',lessons[1].lessonId);
    expect(public_.summary.total).toBe(1);expect(public_.reviews).toEqual([]);
    expect((await communityFor(pool,alice,'lesson',lessons[1].lessonId)).mine?.state).toBe('held');
    const queue=await moderationQueue(pool,moderator);
    const held=queue.held.find(item=>item.resourceId===lessons[1].lessonId)!;
    expect(held.comment).toContain('example.com');
    await expect(moderateReview(pool,alice,held.id,'publish','')).rejects.toMatchObject({status:403});
    await expect(moderateReview(pool,moderator,held.id,'hide','')).rejects.toMatchObject({status:400});
    await moderateReview(pool,moderator,held.id,'hide','Please leave out phone numbers and links.');
    expect((await communityFor(pool,null,'lesson',lessons[1].lessonId)).summary.total).toBe(0);
    expect((await communityFor(pool,alice,'lesson',lessons[1].lessonId)).mine).toMatchObject({state:'hidden',moderationNote:'Please leave out phone numbers and links.'});
    // Editing a hidden comment goes back for a check rather than straight back up.
    expect((await review(alice,4,'A lovely lesson for my son.',1)).state).toBe('held');
    await moderateReview(pool,moderator,held.id,'publish','');
    expect((await communityFor(pool,null,'lesson',lessons[1].lessonId)).reviews.map(item=>item.comment)).toEqual(['A lovely lesson for my son.']);
  });
  it('rates paths, and summaries follow what the visitor may read',async()=>{
    await saveReview(pool,alice,{kind:'path',id:path.pathId,revisionId:path.revisionId,rating:5,comment:'A good order.'});
    await expect(saveReview(pool,admin,{kind:'path',id:path.pathId,revisionId:path.revisionId,rating:5})).rejects.toMatchObject({status:403});
    expect((await communityFor(pool,null,'path',path.pathId)).summary).toMatchObject({total:1,average:5});
    // A retired lesson stays rateable for a parent who saved it, but disappears publicly.
    await saveResource(pool,bob,'lesson',lessons[1].revisionId);
    await setPublished(pool,admin,lessons[1].revisionId,false,'Retired for a ratings test.');
    expect((await communityFor(pool,null,'lesson',lessons[1].lessonId)).summary.total).toBe(0);
    expect((await communityFor(pool,bob,'lesson',lessons[1].lessonId)).summary.total).toBe(1);
    await expect(review(bob,5,'',1)).resolves.toMatchObject({state:'visible'});
    await expect(review(carol,5,'',1)).rejects.toMatchObject({status:404});
  });
});

describe('content reports and moderation',()=>{
  it('lets a parent report what they can see once, keeps reports private and lets moderators decide',async()=>{
    const report=await reportContent(pool,alice,{target:'lesson',id:lessons[0].lessonId,revisionId:lessons[0].revisionId,category:'factual',details:'Page 1 says the Sun is a planet.'});
    await expect(reportContent(pool,alice,{target:'lesson',id:lessons[0].lessonId,revisionId:lessons[0].revisionId,category:'print'})).rejects.toMatchObject({status:409});
    await expect(reportContent(pool,alice,{target:'lesson',id:lessons[2].lessonId,revisionId:lessons[2].revisionId,category:'factual'})).rejects.toMatchObject({status:404});
    await expect(reportContent(pool,alice,{target:'lesson',id:lessons[0].lessonId,revisionId:lessons[0].revisionId,category:'other',details:''})).rejects.toMatchObject({status:400});
    expect((await withContentActor(pool,bob,client=>client.query('SELECT id FROM content_report WHERE id=$1',[report.id]))).rowCount).toBe(0);
    expect((await withContentActor(pool,alice,client=>client.query('SELECT id FROM content_report WHERE id=$1',[report.id]))).rowCount).toBe(1);
    await expect(resolveReport(pool,alice,report.id,{action:'resolve',note:'Fixed it myself'})).rejects.toMatchObject({status:403});
    await expect(moderationQueue(pool,alice)).rejects.toMatchObject({status:403});
    await resolveReport(pool,moderator,report.id,{action:'resolve',note:'Corrected in a new revision.'});
    await expect(resolveReport(pool,moderator,report.id,{action:'dismiss',note:'Changed my mind.'})).rejects.toMatchObject({status:409});
    await expect(withContentActor(pool,moderator,client=>client.query("UPDATE content_report SET status='open',resolution='' WHERE id=$1",[report.id]))).rejects.toMatchObject({code:'23514'});
    // Once decided, the same parent may report something new about the lesson.
    await expect(reportContent(pool,alice,{target:'lesson',id:lessons[0].lessonId,revisionId:lessons[0].revisionId,category:'print'})).resolves.toBeDefined();
  });
  it('reports a visible review (not one’s own) and can hide it in the same decision',async()=>{
    const comment=(await owner.query("SELECT id FROM resource_review WHERE lesson_id=$1 AND user_id=$2",[lessons[0].lessonId,alice])).rows[0].id;
    await expect(reportContent(pool,alice,{target:'review',id:comment,category:'spam'})).rejects.toMatchObject({status:404});
    await expect(reportContent(pool,bob,{target:'review',id:comment,category:'factual'})).rejects.toMatchObject({status:400});
    const report=await reportContent(pool,carol,{target:'review',id:comment,category:'abusive',details:'Unkind words.'});
    const queued=(await moderationQueue(pool,moderator)).reports.find(item=>item.id===report.id)!;
    expect(queued).toMatchObject({target:'review',status:'open',review:{id:comment,kind:'lesson'}});
    await resolveReport(pool,moderator,report.id,{action:'resolve',note:'Hidden after review.',hideReview:true});
    expect((await communityFor(pool,null,'lesson',lessons[0].lessonId)).reviews.some(item=>item.id===comment)).toBe(false);
  });
  it('withdrawn lessons drop out of summaries and cannot be rated or reported',async()=>{
    await withContentActor(pool,admin,client=>withdrawForTest(client,lessons[1].revisionId));
    expect((await communityFor(pool,bob,'lesson',lessons[1].lessonId)).summary.total).toBe(0);
    await expect(review(bob,2,'',1)).rejects.toMatchObject({status:404});
    await expect(reportContent(pool,bob,{target:'lesson',id:lessons[1].lessonId,revisionId:lessons[1].revisionId,category:'safety'})).rejects.toMatchObject({status:404});
  });
  it('account deletion removes ratings and keeps reports without the reporter',async()=>{
    const reports=(await owner.query('SELECT count(*)::int AS n FROM content_report WHERE reporter_id=$1',[carol])).rows[0].n;
    expect(reports).toBeGreaterThan(0);
    await owner.query('DELETE FROM auth_user WHERE id=$1',[carol]);
    expect((await owner.query('SELECT count(*)::int AS n FROM resource_review WHERE user_id=$1',[carol])).rows[0].n).toBe(0);
    expect((await owner.query("SELECT count(*)::int AS n FROM content_report WHERE reporter_id IS NULL AND details='Unkind words.'")).rows[0].n).toBe(1);
  });
});

describe('privacy-conscious funnel totals',()=>{
  it('counts anonymous daily totals, skips GPC/DNT visitors and shows totals only to staff',async()=>{
    const today=new Date().toISOString().slice(0,10);
    const before=(await funnelTotals(pool,moderator,1)).find(row=>row.event==='report')?.total??0;
    await recordFunnel(pool,'report');await recordFunnel(pool,'report',new Headers({'sec-gpc':'1'}));await recordFunnel(pool,'report',new Headers({dnt:'1'}));
    const rows=await funnelTotals(pool,moderator,1);
    expect(rows.find(row=>row.event==='report')).toEqual({day:today,event:'report',total:before+1});
    expect((await funnelTotals(pool,alice,1)).every(row=>row.event===null)).toBe(true);
    const columns=(await owner.query("SELECT column_name FROM information_schema.columns WHERE table_name='funnel_daily' ORDER BY 1")).rows.map(row=>row.column_name);
    expect(columns).toEqual(['day','event','total']);
  });
});
