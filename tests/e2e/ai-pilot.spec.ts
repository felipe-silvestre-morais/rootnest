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
    await pool.query('UPDATE ai_pilot_control SET prompt_template=NULL,details_template=NULL');
    await pool.query('DELETE FROM generation_request WHERE owner_id=(SELECT id FROM auth_user WHERE email=$1)',[cleanupEmail]);
    await pool.query('DELETE FROM lesson WHERE owner_id=(SELECT id FROM auth_user WHERE email=$1)',[cleanupEmail]);await pool.query('DELETE FROM auth_user WHERE email=$1',[cleanupEmail]);await pool.query(`DELETE FROM topic t WHERE t.title ~ '^Shapes at home [0-9a-f]{8}$' AND NOT EXISTS(SELECT FROM lesson l WHERE l.primary_topic_id=t.id)`);await cleanupMedia(pool,store);
  }finally{await pool.end();store.close();cleanupEmail='';}
});
// Local operator commands, never HTTP: role grants and one pass of the AI worker with the offline provider.
const run=(script:string,...args:string[])=>execFileSync(process.execPath,['--env-file-if-exists=.env.local','--import','tsx',script,...args],{cwd:process.cwd(),stdio:'pipe',env:{...process.env,AI_PILOT_ENABLED:'true',AI_PROVIDER:'fake'}});

test('admin queues an AI lesson, sees it drawn and traced, evaluates it and opens the draft',async({page,request},testInfo)=>{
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
  // New admins can see the whole flow before they start.
  await page.getByRole('link',{name:'How it works'}).click();
  const flow=page.getByRole('region',{name:'How an AI lesson is made'});await expect(flow.getByText('Write the details',{exact:true})).toBeVisible();
  // Each prompt has its own page on the Prompts tab.
  await page.getByRole('link',{name:'Prompts',exact:true}).click();await page.getByRole('link',{name:'Page 1 image prompt'}).click();
  const imageTemplate=page.getByRole('region',{name:'Page 1 image prompt'});
  await imageTemplate.getByLabel('Text you can edit',{exact:true}).fill('Make it for {grade}');await imageTemplate.getByRole('button',{name:'Save',exact:true}).click();await expect(imageTemplate.getByRole('alert').filter({hasText:'{grade}'})).toBeVisible();
  await imageTemplate.getByLabel('Text you can edit',{exact:true}).fill('Keep it playful. Topic: {topic}.\n{prompt}');await imageTemplate.getByRole('button',{name:'Save',exact:true}).click();await expect(imageTemplate.getByText('Saved. New AI requests will use it.')).toBeVisible();
  await page.getByRole('link',{name:'Lesson details prompt'}).click();const detailsTemplate=page.getByRole('region',{name:'Lesson details prompt'});
  await expect(detailsTemplate.getByLabel('Text you can edit',{exact:true})).toHaveValue(/Use only what the pages teach/);
  await detailsTemplate.getByLabel('Text you can edit',{exact:true}).fill('Write the details for {topic}, ages {ageMin}–{ageMax}, {pageCount} page(s). Keep it warm.');await detailsTemplate.getByRole('button',{name:'Save',exact:true}).click();await expect(detailsTemplate.getByText('Saved. New AI requests will use it.')).toBeVisible();
  await page.getByRole('link',{name:'Overview'}).click();await page.getByRole('link',{name:'Create a lesson with AI'}).click();await expect(page).toHaveURL(/\/admin\/lessons\/new$/);
  await expect(page.getByLabel('Subject',{exact:true}).locator('option:checked')).toHaveText('General');await page.getByLabel('Topic',{exact:true}).fill(`Shapes at home ${email.slice(11,19)}`);
  await page.getByLabel('Age',{exact:true}).selectOption({label:'All ages (3–13)'});await page.getByLabel('Difficulty',{exact:true}).selectOption('developing');await page.getByLabel('Lesson type',{exact:true}).selectOption({label:'Explain'});
  await expect(page.getByLabel('More details',{exact:true})).toHaveCount(0);
  await page.getByLabel('Page 1 covers',{exact:true}).fill('Email me at someone@example.com about circles and squares');
  await page.locator('summary',{hasText:'See the full prompt'}).click();await expect(page.locator('.ai-full-prompt-text')).toContainText('Keep it playful. Topic: Shapes at home');await expect(page.locator('.ai-full-prompt-text')).toContainText('someone@example.com');
  await mkdir('artifacts/spec-09',{recursive:true});await page.screenshot({path:`artifacts/spec-09/create-${testInfo.project.name}.png`,fullPage:true});
  await page.getByRole('button',{name:'Create lesson'}).click();
  await expect(page.getByRole('alert').filter({hasText:'email address'})).toBeVisible();
  await expect(page.getByLabel('Paper size',{exact:true})).toHaveValue('A4');await expect(page.getByLabel('Orientation',{exact:true})).toHaveValue('portrait');await page.getByLabel('Orientation',{exact:true}).selectOption('landscape');
  await page.getByLabel('Page 1 covers',{exact:true}).fill('Notice circles and squares in everyday objects.');
  await page.getByRole('button',{name:'Create lesson'}).click();
  await expect(page).toHaveURL(/\/admin\/lessons\/creating\/[0-9a-f-]{36}$/);await expect(page.getByRole('heading',{name:'Creating your lesson'})).toBeVisible();
  const requestId=page.url().split('/').pop();await page.screenshot({path:`artifacts/spec-09/creating-${testInfo.project.name}.png`,fullPage:true});
  run('scripts/ai-worker.ts');
  await expect(page.getByText('AI-generated draft, not yet reviewed.')).toBeVisible({timeout:15000});
  await expect(page.getByLabel('Lesson title',{exact:true})).not.toHaveValue('');await expect(page.getByLabel('Age',{exact:true})).toHaveValue('0');await expect(page.getByLabel('Difficulty',{exact:true})).toHaveValue('developing');await expect(page.getByLabel('Lesson type',{exact:true})).toHaveValue('explain');
  await expect(page.getByLabel('Learning goals',{exact:true})).not.toHaveValue('');await expect(page.getByLabel('Parent guidance',{exact:true})).not.toHaveValue('');await expect(page.getByLabel('Answers and discussion notes',{exact:true})).not.toHaveValue('');await expect(page.getByRole('button',{name:/Remove .*shapes at home/i})).toBeVisible();
  await page.goto(`/admin/ai/${requestId}`);
  await expect(page.getByText('Draft ready',{exact:true}).first()).toBeVisible();
  await expect(page.getByRole('article',{name:'Page 1, version 1'})).toBeVisible();await expect(page.getByRole('article',{name:'Page 1, version 2'})).toHaveCount(0);
  const trace=page.getByRole('region',{name:'Trace'});
  const written=trace.locator('details').filter({has:page.locator('summary',{hasText:'Lesson details'})});await written.locator('summary').click();
  await expect(written.getByText(/SAFETY RULES/).first()).toBeVisible();await expect(written.getByText(/Keep it warm/).first()).toBeVisible();await expect(trace.getByText(/Keep it playful/).first()).toBeAttached();
  const written2=page.getByRole('region',{name:'Lesson details'});await expect(written2).toContainText('Page 1 description');await expect(written2).toContainText('What to know first');
  await expect(trace.getByRole('row',{name:/Image safety check/})).toBeVisible();
  await page.getByRole('radio',{name:'4'}).check();await page.getByRole('radio',{name:'Yes'}).check();
  await page.getByLabel('Evaluation notes').fill('Clear pages; check the answers.');
  await page.getByRole('button',{name:'Save evaluation'}).click();await expect(page.getByText('Evaluation saved.')).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await mkdir('artifacts/spec-09',{recursive:true});
  await page.screenshot({path:`artifacts/spec-09/request-${testInfo.project.name}.png`,fullPage:true});
  const csv=await page.request.get('/api/admin/ai/export?kind=attempts',{maxRetries:2});
  expect(csv.headers()['content-type']).toContain('text/csv');expect(await csv.text()).toContain('page_image');
  await page.getByRole('link',{name:'Open draft in Lesson Studio'}).click();
  await expect(page.getByText('AI-generated draft, not yet reviewed.')).toBeVisible();
  await expect(page.getByLabel('Lesson title',{exact:true})).not.toHaveValue('');
  await page.goto('/admin/ai');
  await expect(page.getByRole('region',{name:'Pilot status'})).toContainText('fake');
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/spec-09/pilot-${testInfo.project.name}.png`,fullPage:true});
});
