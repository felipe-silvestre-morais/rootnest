import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {addTopic,adminSubjects,createSubject,declineSuggestion,mySuggestions,setSubjectIcon,suggestSubject} from '@/server/subjects/service';
import {catalogueSubjects} from '@/server/catalogue/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const tag=randomUUID().slice(0,6).replace(/[0-9]/g,'x'),admin=`subjects-admin-${randomUUID()}`,alice=`subjects-a-${randomUUID()}`,bob=`subjects-b-${randomUUID()}`,moderator=`subjects-m-${randomUUID()}`;
const users=[admin,alice,bob,moderator],name=`Astronomy ${tag}`,rows=async(actor:string,sql:string,values:unknown[]=[])=>withContentActor(pool,actor,async client=>(await client.query(sql,values)).rows);
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
});
afterAll(async()=>{
  const ids=(await owner.query('SELECT id FROM subject WHERE name ILIKE $1',[`%${tag}%`])).rows.map(row=>row.id);
  await owner.query('DELETE FROM subject_suggestion WHERE user_id=ANY($1) OR subject_id=ANY($2)',[users,ids]);await owner.query('DELETE FROM topic WHERE subject_id=ANY($1)',[ids]);await owner.query('DELETE FROM subject WHERE id=ANY($1)',[ids]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await pool.end();await owner.end();
});
describe('subject suggestions and subject management',()=>{
  it('lets parents suggest, screens and de-duplicates, and keeps suggestions private',async()=>{
    await suggestSubject(pool,alice,{name,note:'Stars and planets for ages 8–11'});
    await expect(suggestSubject(pool,alice,{name:name.toUpperCase()})).rejects.toMatchObject({status:409});
    await expect(suggestSubject(pool,alice,{name:'Visit www.example.com'})).rejects.toBeDefined();
    await suggestSubject(pool,bob,{name});
    expect((await mySuggestions(pool,alice)).map(item=>item.status)).toEqual(['open']);
    expect(await rows(bob,'SELECT * FROM subject_suggestion WHERE user_id=$1',[alice])).toEqual([]);
    expect(await rows(moderator,'SELECT * FROM subject_suggestion')).toEqual([]);
    await expect(rows(alice,"INSERT INTO subject_suggestion(user_id,name) VALUES($1,'Forged')",[bob])).rejects.toBeDefined();
  });
  it('lets only administrators add subjects and topics or decide suggestions',async()=>{
    await expect(createSubject(pool,moderator,{name:`Cooking ${tag}`,topic:'Baking'})).rejects.toMatchObject({status:403});
    await expect(rows(alice,`INSERT INTO subject(id,name) VALUES('forged-${tag}','Forged')`)).rejects.toBeDefined();
    await expect(rows(moderator,"UPDATE subject_suggestion SET status='declined'")).resolves.toEqual([]);
    const suggestion=(await mySuggestions(pool,alice))[0];
    await expect(createSubject(pool,admin,{name,topic:'The night sky',suggestionId:suggestion.id,icon:'rocket'})).rejects.toMatchObject({status:400});
    const created=await createSubject(pool,admin,{name,topic:'The night sky',suggestionId:suggestion.id,icon:'Astronomy'});
    expect(created).toMatchObject({name,created:true});
    for(const parent of [alice,bob])expect((await mySuggestions(pool,parent))[0]).toMatchObject({status:'added',subjectId:created.subjectId,subjectName:name});
    await expect(createSubject(pool,admin,{name,topic:'Again'})).rejects.toMatchObject({status:409});
    await expect(suggestSubject(pool,alice,{name})).rejects.toMatchObject({status:409,message:expect.stringContaining('already has')});
    await addTopic(pool,admin,created.subjectId,'Planets');await expect(addTopic(pool,admin,created.subjectId,'planets')).rejects.toMatchObject({status:409});
    const subject=(await adminSubjects(pool,admin)).subjects.find(item=>item.id===created.subjectId);
    expect(subject?.topics.map(item=>item.title).sort()).toEqual(['Planets','The night sky']);expect(subject?.published).toBe(0);expect(subject?.icon).toBe('Astronomy');
    await expect(setSubjectIcon(pool,moderator,created.subjectId,'Nature')).rejects.toMatchObject({status:403});
    await setSubjectIcon(pool,admin,created.subjectId,'Nature');expect((await catalogueSubjects(pool)).find(item=>item.id===created.subjectId)?.icon).toBe('Nature');
  });
  it('declines with a note the parent sees, and decides each suggestion once',async()=>{
    await suggestSubject(pool,alice,{name:`Knitting ${tag}`});const open=(await mySuggestions(pool,alice)).find(item=>item.status==='open')!;
    await expect(declineSuggestion(pool,moderator,open.id,'No')).rejects.toMatchObject({status:403});
    await declineSuggestion(pool,admin,open.id,'Lovely idea; we are focusing on core subjects first.');
    expect((await mySuggestions(pool,alice)).find(item=>item.id===open.id)).toMatchObject({status:'declined',decisionNote:'Lovely idea; we are focusing on core subjects first.'});
    await expect(declineSuggestion(pool,admin,open.id,'')).rejects.toMatchObject({status:409});
    await expect(rows(admin,"UPDATE subject_suggestion SET status='open' WHERE id=$1",[open.id])).rejects.toBeDefined();
  });
});
