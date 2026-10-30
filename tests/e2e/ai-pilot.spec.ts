import {randomUUID} from 'node:crypto';
import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';
import {createObjectStore} from '../../src/server/media/store';
import {cleanupMedia} from '../../src/server/media/service';

let cleanupEmail='';
test.afterEach(async()=>{
  if(!cleanupEmail)return;
  const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};
  if(env.APP_ENV!=='development'||!['localhost','127.0.0.1'].includes(new URL(env.MIGRATION_DATABASE_URL??'').hostname))throw new Error('Browser cleanup requires local development services.');
  const pool=createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL}),store=createObjectStore(env);
  try{
    await pool.query('DELETE FROM generation_request WHERE owner_id=(SELECT id FROM auth_user WHERE email=$1)',[cleanupEmail]);
    await pool.query('DELETE FROM auth_user WHERE email=$1',[cleanupEmail]);await cleanupMedia(pool,store);
  }finally{await pool.end();store.close();cleanupEmail='';}
});
// Local operator commands, never HTTP: role grants and one pass of the AI worker with the offline provider.
const run=(script:string,...args:string[])=>execFileSync(process.execPath,['--env-file-if-exists=.env.local','--import','tsx',script,...args],{cwd:process.cwd(),stdio:'pipe',env:{...process.env,AI_PILOT_ENABLED:'true',AI_PROVIDER:'fake'}});

test('admin queues an AI lesson, sees it planned, reviewed and traced, evaluates it and opens the draft',async({page,request},testInfo)=>{
  test.setTimeout(90000);
  const email=`ai-browser-${randomUUID()}@example.test`,password='A creative parent password 123!';cleanupEmail=email;
  const registered=await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Pilot Admin',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});expect(registered.status()).toBe(200);
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  expect((await page.request.get('/api/admin/ai')).status()).toBe(403);
  expect((await request.get('/api/admin/ai/export?kind=attempts')).status()).toBe(401);
  run('scripts/set-account-role.ts',email,'admin');
  await page.goto('/admin/lessons');await page.getByRole('link',{name:'AI pilot'}).click();await expect(page).toHaveURL(/\/admin\/ai$/);
  await expect(page.getByRole('heading',{name:'AI pilot',level:1})).toBeVisible();
  await page.getByLabel('What should the child learn?').fill('Notice circles and squares in everyday objects');
  await page.getByLabel('Notes for the designer').fill('Email me at someone@example.com');
  await page.getByRole('button',{name:'Queue AI lesson'}).click();
  await expect(page.getByRole('alert').filter({hasText:'email address'})).toBeVisible();
  await page.getByLabel('Notes for the designer').fill('Use household objects. fake:revise');
  await page.getByRole('radio',{name:'Two pages (front and back)'}).check();
  await page.getByRole('button',{name:'Queue AI lesson'}).click();
  await expect(page).toHaveURL(/\/admin\/ai\/[0-9a-f-]{36}$/);await expect(page.getByText('Queued',{exact:true})).toBeVisible();
  run('scripts/ai-worker.ts');
  await expect(page.getByText('Draft ready',{exact:true}).first()).toBeVisible({timeout:15000});
  await expect(page.getByRole('status').first()).toContainText('2 regenerated after review');
  await expect(page.getByRole('article',{name:'Page 1, version 2'})).toBeVisible();
  await expect(page.getByRole('article',{name:'Page 1, version 1'})).toContainText('Revise');
  const trace=page.getByRole('region',{name:'Trace'});
  await trace.locator('summary',{hasText:'Lesson plan'}).click();
  await expect(trace.getByText(/SAFETY RULES/).first()).toBeVisible();
  await expect(trace.getByRole('row',{name:/Image review/})).toBeVisible();
  await page.getByRole('radio',{name:'4'}).check();await page.getByRole('radio',{name:'Yes'}).check();
  await page.getByLabel('Evaluation notes').fill('Clear pages; check the answers.');
  await page.getByRole('button',{name:'Save evaluation'}).click();await expect(page.getByText('Evaluation saved.')).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await mkdir('artifacts/spec-09',{recursive:true});
  await page.screenshot({path:`artifacts/spec-09/request-${testInfo.project.name}.png`,fullPage:true});
  const csv=await page.request.get('/api/admin/ai/export?kind=attempts',{maxRetries:2});
  expect(csv.headers()['content-type']).toContain('text/csv');expect(await csv.text()).toContain('image_review');
  await page.getByRole('link',{name:'Open draft in Lesson Studio'}).click();
  await expect(page.getByText('AI-generated draft, not yet reviewed.')).toBeVisible();
  await expect(page.getByLabel('Lesson title',{exact:true})).not.toHaveValue('');
  await expect(page.getByRole('heading',{name:'Page 2',exact:true})).toBeVisible();
  await page.goto('/admin/ai');
  await expect(page.getByRole('region',{name:'Pilot status'})).toContainText('fake');
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/spec-09/pilot-${testInfo.project.name}.png`,fullPage:true});
});
