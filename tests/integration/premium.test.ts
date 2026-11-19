import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {cancelSubscription,currentSubscription,subscribe,viewerAccess} from '@/server/subscriptions/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`premium-admin-${randomUUID()}`,moderator=`premium-mod-${randomUUID()}`,alice=`premium-a-${randomUUID()}`,bob=`premium-b-${randomUUID()}`,subject=`premium-${randomUUID().slice(0,8)}`;
const users=[admin,moderator,alice,bob];let topic:string;const lessons:string[]=[],paths:string[]=[];
const premiumFor=(actor:string)=>withContentActor(pool,actor,async client=>(await client.query('SELECT app_has_premium() AS p')).rows[0].p as boolean);
beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);topic=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'p','P') RETURNING id",[subject])).rows[0].id;
});
afterAll(async()=>{
  if(paths.length)await owner.query('DELETE FROM learning_path WHERE id=ANY($1)',[paths]);
  if(lessons.length)await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessons]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await owner.query('DELETE FROM topic WHERE id=$1',[topic]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);
  await pool.end();await owner.end();
});
describe('subscription service',()=>{
  it('subscribe twice keeps one active subscription',async()=>{
    const [first,second]=await Promise.all([subscribe(pool,alice,'month'),subscribe(pool,alice,'month')]);
    expect(first.id).toBe(second.id);
    expect((await owner.query("SELECT count(*)::int AS n FROM subscription WHERE user_id=$1 AND status='active'",[alice])).rows[0].n).toBe(1);
    expect(await currentSubscription(pool,alice)).toMatchObject({id:first.id,interval:'month',status:'active'});
  });
  it('cancel then subscribe makes a new active row',async()=>{
    const before=(await currentSubscription(pool,alice))!;
    expect(await cancelSubscription(pool,alice)).toEqual({canceled:true});
    expect(await cancelSubscription(pool,alice)).toEqual({canceled:false});
    expect(await currentSubscription(pool,alice)).toBeNull();
    const again=await subscribe(pool,alice,'year');expect(again.id).not.toBe(before.id);
    const days=(new Date(again.renewsAt).getTime()-Date.now())/86400000;expect(days).toBeGreaterThan(360);expect(days).toBeLessThan(370);
    await cancelSubscription(pool,alice);
  });
  it('viewerAccess reflects signed-in and premium',async()=>{
    expect(await viewerAccess(pool,null)).toEqual({premium:false,signedIn:false});
    expect(await viewerAccess(pool,alice)).toEqual({premium:false,signedIn:true});
    expect(await viewerAccess(pool,admin)).toEqual({premium:true,signedIn:true});
  });
  it('rejects an unknown interval',async()=>{
    await expect(subscribe(pool,alice,'week' as 'month')).rejects.toMatchObject({status:400});
  });
});
describe('premium schema',()=>{
  it('rejects a premium contributed lesson',async()=>{
    const id=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id,contributed) VALUES($1,$2,true) RETURNING id',[alice,topic])).rows[0].id;lessons.push(id);
    await expect(owner.query('UPDATE lesson SET premium=true WHERE id=$1',[id])).rejects.toMatchObject({code:'23514'});
  });
  it('rejects a premium parent path',async()=>{
    const id=(await owner.query("INSERT INTO learning_path(owner_id,subject_id,kind) VALUES($1,$2,'parent') RETURNING id",[alice,subject])).rows[0].id;paths.push(id);
    await expect(owner.query('UPDATE learning_path SET premium=true WHERE id=$1',[id])).rejects.toMatchObject({code:'23514'});
  });
  it('lets only admins change the premium flag',async()=>{
    const mine=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[alice,topic])).rows[0].id;lessons.push(mine);
    await expect(withContentActor(pool,alice,client=>client.query('UPDATE lesson SET premium=true WHERE id=$1',[mine]))).rejects.toMatchObject({code:'42501'});
    const id=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topic])).rows[0].id;lessons.push(id);
    await withContentActor(pool,admin,client=>client.query('UPDATE lesson SET premium=true WHERE id=$1',[id]));
    expect((await owner.query('SELECT premium FROM lesson WHERE id=$1',[id])).rows[0].premium).toBe(true);
  });
  it('app_has_premium is false for a parent, true for admin and moderator, true after subscribe_premium',async()=>{
    expect(await premiumFor(alice)).toBe(false);expect(await premiumFor(admin)).toBe(true);expect(await premiumFor(moderator)).toBe(true);
    await withContentActor(pool,bob,client=>client.query("SELECT * FROM subscribe_premium('month')"));
    expect(await premiumFor(bob)).toBe(true);
    await withContentActor(pool,bob,client=>client.query('SELECT cancel_premium()'));
    expect(await premiumFor(bob)).toBe(false);
  });
  it('one active subscription per user',async()=>{
    await owner.query("INSERT INTO subscription(user_id,plan,billing_interval,status,current_period_end) VALUES($1,'premium','month','active',now())",[alice]);
    await expect(owner.query("INSERT INTO subscription(user_id,plan,billing_interval,status,current_period_end) VALUES($1,'premium','month','active',now())",[alice])).rejects.toMatchObject({code:'23505'});
    await owner.query('DELETE FROM subscription WHERE user_id=$1',[alice]);
  });
  it('a parent reads only their own subscriptions',async()=>{
    await withContentActor(pool,bob,client=>client.query("SELECT * FROM subscribe_premium('year')"));
    expect((await withContentActor(pool,alice,client=>client.query('SELECT * FROM subscription'))).rowCount).toBe(0);
    expect((await withContentActor(pool,bob,client=>client.query("SELECT * FROM subscription WHERE status='active'"))).rowCount).toBe(1);
    await withContentActor(pool,bob,client=>client.query('SELECT cancel_premium()'));
  });
});
