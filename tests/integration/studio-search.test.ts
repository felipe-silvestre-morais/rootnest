import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {searchStudio,studioQuery} from '@/server/authoring/service';
import {withContentActor} from '@/server/db/content-context';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`finder-${randomUUID()}`,parent=`finder-parent-${randomUUID()}`,word=`quokka${randomUUID().slice(0,6)}`,subject=`finder-${randomUUID().slice(0,8)}`;
let topicId:string;
async function lesson(by:string,title:string,status:'draft'|'pending'='draft',contributed=false){
  const id=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,$3) RETURNING id',[by,topicId,contributed])).rows[0].id as string;
  const revision=(await owner.query('INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max) VALUES($1,1,$2,4,7) RETURNING id',[id,title])).rows[0].id;
  if(status==='pending') await withContentActor(pool,by,async client=>{await client.query("SELECT set_config('entrello.editorial',$1,true)",[JSON.stringify({action:'submit'})]);await client.query("UPDATE lesson_revision SET status='pending' WHERE id=$1",[revision]);});
  return id;
}
const find=(q:Record<string,string>)=>searchStudio(pool,admin,studioQuery({subject,...q}));
beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES($1,'Finder test')",[subject]);
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,$2,'Hidden animals') RETURNING id",[subject,randomUUID()])).rows[0].id;
  await lesson(admin,`Volcano ${word} adventure`);
  await lesson(admin,`Counting with ${word}`,'pending');
  await lesson(admin,'Rivers and rain');
  await lesson(parent,`Secret ${word} draft`,'draft',true);
});
afterAll(async()=>{
  await owner.query('DELETE FROM lesson WHERE primary_topic_id=$1',[topicId]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);
  await pool.end();await owner.end();
});
describe('Lesson Studio search',()=>{
  it('finds lessons by part of a word, counts each state and includes parents\' drafts',async()=>{
    const found=await find({q:word.slice(0,9)});
    expect(found.items.map(item=>item.title).sort()).toEqual([`Counting with ${word}`,`Secret ${word} draft`,`Volcano ${word} adventure`]);
    expect(found.counts).toMatchObject({all:3,draft:2,review:1});
    expect((await find({})).counts.all).toBe(4);expect((await find({made:'parent'})).items.map(item=>item.title)).toEqual([`Secret ${word} draft`]);
  });
  it('still finds a lesson when the search has a typo',async()=>{
    expect((await find({q:`volcanoe ${word}`})).items.map(item=>item.title)).toEqual([`Volcano ${word} adventure`]);
  });
  it('filters by state and topic, and searches topic names',async()=>{
    expect((await find({state:'review'})).items.map(item=>item.state)).toEqual(['review']);
    expect((await find({q:'hidden animals'})).counts.all).toBe(4);
    expect((await find({topic:topicId,q:'rivers'})).items.map(item=>item.title)).toEqual(['Rivers and rain']);
  });
  it('ignores unexpected filters in the address',()=>{
    expect(studioQuery({state:'nope',topic:'x',age:'99',page:'-1',sort:'drop'})).toMatchObject({state:'all',topic:null,age:null,page:1,sort:'recent'});
  });
  it('is only for admins',async()=>{
    await expect(searchStudio(pool,parent,studioQuery({}))).rejects.toMatchObject({status:403});
  });
});
