import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {adminOccasion,readOccasion,setOccasion,siteOccasion} from '@/server/occasions/service';
import {adminOverview} from '@/server/admin/overview';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`occasion-admin-${randomUUID()}`,moderator=`occasion-m-${randomUUID()}`,parent=`occasion-p-${randomUUID()}`,users=[admin,moderator,parent];
let before='none';
beforeAll(async()=>{
  before=(await owner.query('SELECT occasion FROM site_occasion')).rows[0].occasion;
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
});
afterAll(async()=>{
  await owner.query('UPDATE site_occasion SET occasion=$1,updated_by=NULL',[before]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);await pool.end();await owner.end();
});
describe('the site occasion theme',()=>{
  it('lets an administrator turn Christmas on and off, and records who changed it',async()=>{
    expect(await setOccasion(pool,admin,'christmas')).toBe('christmas');
    expect(await readOccasion(pool)).toBe('christmas');
    expect(await siteOccasion(pool)).toBe('christmas');
    expect(await adminOccasion(pool,admin)).toMatchObject({occasion:'christmas'});
    expect((await owner.query('SELECT updated_by FROM site_occasion')).rows[0].updated_by).toBe(admin);
    expect((await adminOverview(pool,moderator)).occasion).toBe('christmas');
    expect(await setOccasion(pool,admin,'none')).toBe('none');
    // Saving clears this process's shared copy straight away.
    expect(await siteOccasion(pool)).toBe('none');
  });
  it('refuses themes it does not know',async()=>{
    for(const value of ['easter','Christmas','',null,{occasion:'christmas'}])await expect(setOccasion(pool,admin,value)).rejects.toMatchObject({status:400});
  });
  it('keeps the choice for administrators only, even when asked directly',async()=>{
    for(const actor of [moderator,parent])await expect(setOccasion(pool,actor,'christmas')).rejects.toMatchObject({status:403});
    await expect(adminOccasion(pool,moderator)).rejects.toMatchObject({status:403});
    const changed=await withContentActor(pool,parent,async client=>(await client.query("UPDATE site_occasion SET occasion='christmas' RETURNING occasion")).rowCount);
    expect(changed).toBe(0);
    await expect(withContentActor(pool,admin,client=>client.query("UPDATE site_occasion SET updated_at=now() - interval '1 day', singleton=true"))).rejects.toBeDefined();
    await expect(withContentActor(pool,admin,client=>client.query('INSERT INTO site_occasion(singleton) VALUES(true)'))).rejects.toBeDefined();
    await expect(withContentActor(pool,admin,client=>client.query('DELETE FROM site_occasion'))).rejects.toBeDefined();
    await expect(owner.query("UPDATE site_occasion SET occasion='Not A Theme!'")).rejects.toBeDefined();
    expect(await readOccasion(pool)).toBe('none');
  });
  it('lets any visitor read the choice without signing in',async()=>{
    expect(await withContentActor(pool,null,async client=>(await client.query('SELECT occasion FROM site_occasion')).rows)).toEqual([{occasion:'none'}]);
  });
});
