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
    await pool.query('UPDATE ai_pilot_control SET path_template=NULL');
    await pool.query('DELETE FROM learning_path WHERE owner_id=(SELECT id FROM auth_user WHERE email=$1)',[cleanupEmail]);
    await pool.query('DELETE FROM generation_request WHERE owner_id=(SELECT id FROM auth_user WHERE email=$1)',[cleanupEmail]);
    await pool.query('DELETE FROM lesson WHERE owner_id=(SELECT id FROM auth_user WHERE email=$1)',[cleanupEmail]);await pool.query('DELETE FROM auth_user WHERE email=$1',[cleanupEmail]);await pool.query(`DELETE FROM topic t WHERE t.title ~ '^Telling time [0-9a-f]{8}$' AND NOT EXISTS(SELECT FROM lesson l WHERE l.primary_topic_id=t.id)`);await cleanupMedia(pool,store);
  }finally{await pool.end();store.close();cleanupEmail='';}
});
// Local operator commands, never HTTP: role grants and one pass of the AI worker with the offline provider.
const run=(script:string,...args:string[])=>execFileSync(process.execPath,['--env-file-if-exists=.env.local','--import','tsx',script,...args],{cwd:process.cwd(),stdio:'pipe',env:{...process.env,AI_PILOT_ENABLED:'true',AI_PROVIDER:'fake'}});

test('admin plans a learning path with AI, edits its planned lessons and generates one',async({page,request},testInfo)=>{
  test.setTimeout(120000);
  const email=`ai-path-${randomUUID()}@example.test`,password='A creative parent password 123!',topic=`Telling time ${email.slice(8,16)}`;cleanupEmail=email;
  const registered=await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Path Admin',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});expect(registered.status()).toBe(200);
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  run('scripts/set-account-role.ts',email,'admin');

  // The pilot explains the path flow, and the path has its own prompts.
  await page.goto('/admin/ai/how');
  await expect(page.getByRole('region',{name:'How an AI learning path is made'}).getByText('Plan the lessons',{exact:true})).toBeVisible();
  await page.goto('/admin/ai/prompts?p=pageTwo');
  await expect(page.getByRole('region',{name:'Page 2 activity prompt'}).getByLabel('Text you can edit',{exact:true})).toHaveValue(/one activity that helps the child practise/);
  await page.getByRole('link',{name:'Learning path prompt'}).click();const template=page.getByRole('region',{name:'Learning path prompt'});
  await expect(template.getByLabel('Text you can edit',{exact:true})).toHaveValue(/Plan a learning path about \{topic\}/);
  await template.getByLabel('Text you can edit',{exact:true}).fill('Plan {lessonCount} lessons about {topic} for ages {ageMin}–{ageMax}. Keep it gentle.\n{prompt}');await template.getByRole('button',{name:'Save',exact:true}).click();await expect(template.getByText('Saved. New AI requests will use it.')).toBeVisible();

  await page.goto('/admin/paths');await page.getByRole('link',{name:'Create a learning path'}).click();await expect(page).toHaveURL(/\/admin\/paths\/new$/);
  await expect(page.getByRole('heading',{name:'Create a learning path with AI',level:1})).toBeVisible();
  await page.getByLabel('Topic',{exact:true}).fill(topic);
  await page.getByLabel('Age',{exact:true}).selectOption({label:'Custom ages'});await page.getByLabel('From',{exact:true}).selectOption('5');await page.getByLabel('to',{exact:true}).selectOption('8');
  await expect(page.getByLabel('Number of lessons',{exact:true}).locator('option:checked')).toHaveText('Let AI decide (1–10)');await page.getByLabel('Number of lessons',{exact:true}).selectOption('3');
  await page.getByLabel('More details',{exact:true}).fill('From o’clock to half past, with a paper clock.');
  await page.locator('summary',{hasText:'See the full prompt'}).click();await expect(page.locator('.ai-full-prompt-text')).toContainText(`Plan 3 lessons about ${topic} for ages 5–8. Keep it gentle.`);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await mkdir('artifacts/ai-paths',{recursive:true});await page.screenshot({path:`artifacts/ai-paths/create-${testInfo.project.name}.png`,fullPage:true});
  await page.getByRole('button',{name:'Plan the path'}).click();
  await expect(page).toHaveURL(/\/admin\/paths\/creating\/[0-9a-f-]{36}$/);
  run('scripts/ai-worker.ts');

  // The draft path opens with its lessons planned but not made.
  await expect(page).toHaveURL(/\/admin\/paths\/[0-9a-f-]{36}$/,{timeout:15000});
  await expect(page.getByLabel('Path title',{exact:true})).toHaveValue(/telling time/i);await expect(page.getByLabel('Youngest age',{exact:true})).toHaveValue('5');await expect(page.getByLabel('Oldest age',{exact:true})).toHaveValue('8');
  const planned=page.locator('.path-planned-card');await expect(planned).toHaveCount(3);
  // Already a saved draft, with Save and Publish at the top: no review section or revisions. Existing lessons can be added too.
  await expect(page.getByLabel('Before you begin',{exact:true})).not.toHaveValue('');
  await expect(page.getByRole('button',{name:'Save',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Share a thoughtful journey'})).toHaveCount(0);await expect(page.getByRole('button',{name:/revision/i})).toHaveCount(0);
  await page.getByRole('button',{name:'Add existing lessons'}).click();const picker=page.getByRole('dialog',{name:'Add existing lessons'});await expect(picker).toBeVisible();
  await expect(picker.getByLabel('Search words')).toBeVisible();await expect(picker.getByLabel('Only lessons for ages 5–8, this path\'s ages')).toBeChecked();
  await picker.getByRole('button',{name:'Done'}).click();await expect(picker).toHaveCount(0);
  await page.getByRole('button',{name:'Publish',exact:true}).click();await expect(page.locator('.form-error[role=alert]')).toContainText('Generate every lesson first, or remove the ones you don');
  await page.screenshot({path:`artifacts/ai-paths/path-${testInfo.project.name}.png`,fullPage:true});

  // Edits to the path and its planned lessons are kept with Save.
  await page.getByLabel('Planned lesson 3 title',{exact:true}).fill('Reading the clock at bedtime');
  await page.getByRole('button',{name:'Plan a lesson'}).click();await page.getByLabel('Planned lesson 4 title',{exact:true}).fill('A clock of our own');await page.getByLabel('Planned lesson 4 description',{exact:true}).fill('Make a paper clock together and set it to the times of your day.');
  await page.getByRole('button',{name:'Move planned lesson 4 up'}).click();
  await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByText('Path saved.')).toBeVisible();
  await expect(page.getByLabel('Planned lesson 3 title',{exact:true})).toHaveValue('A clock of our own');await expect(page.getByLabel('Planned lesson 4 title',{exact:true})).toHaveValue('Reading the clock at bedtime');
  await page.reload();await expect(planned).toHaveCount(4);await expect(page.getByLabel('Planned lesson 3 title',{exact:true})).toHaveValue('A clock of our own');
  const pathUrl=page.url(),firstTitle=await page.getByLabel('Planned lesson 1 title',{exact:true}).inputValue();

  // Each planned lesson carries the AI's lesson type and studio choices; the last one is a recap quiz.
  await expect(page.getByLabel('Planned lesson 1 Lesson type',{exact:true})).toHaveValue('explain-practise');await expect(page.getByLabel('Planned lesson 4 Lesson type',{exact:true})).toHaveValue('quiz');
  await expect(planned.first().getByRole('link',{name:/Open in the lesson studio/})).toBeVisible();
  // The planner also planned the pages: lesson 1 teaches on page 1, then has a hands-on page 2.
  await expect(page.getByLabel('Planned lesson 1 Pages',{exact:true})).toHaveValue('2');await expect(page.getByLabel('Planned lesson 1 Page 1 covers',{exact:true})).not.toHaveValue('');
  await expect(page.getByLabel('Planned lesson 1 Page 2 activity',{exact:true})).toHaveValue('hands-on');await expect(page.getByLabel('Planned lesson 1 Page 2 idea',{exact:true})).toHaveValue(/Build a small model/);
  await expect(page.getByLabel('Planned lesson 2 Pages',{exact:true})).toHaveValue('1');await expect(page.getByLabel('Planned lesson 2 Page 2 activity',{exact:true})).toHaveCount(0);
  // Two pages bring a page 2 activity and leave Explain behind.
  await page.getByLabel('Planned lesson 2 Pages',{exact:true}).selectOption('2');
  await expect(page.getByLabel('Planned lesson 2 Lesson type',{exact:true})).toHaveValue('explain-practise');await expect(page.getByLabel('Planned lesson 2 Page 2 activity',{exact:true})).toHaveValue('hands-on');
  await page.getByLabel('Planned lesson 2 Page 2 activity',{exact:true}).selectOption({label:'Sort'});
  await expect(page.getByLabel('Planned lesson 3 Paper size',{exact:true})).toHaveValue('A4');
  await expect(page.getByRole('button',{name:'Generate all 4 lessons'})).toBeVisible();

  // Generate lesson stays on the path page: it saves the change first, then the card shows progress until the draft is ready.
  await page.getByLabel('Planned lesson 1 Difficulty',{exact:true}).selectOption('developing');
  await page.getByRole('button',{name:`Generate ${firstTitle} with AI`}).click();
  await expect(planned.first()).toContainText('Creating the lesson…');expect(page.url()).toBe(pathUrl);
  await expect(page.getByRole('button',{name:'Generate all 3 lessons'})).toBeVisible();
  run('scripts/ai-worker.ts');
  await expect(planned.first()).toContainText('Draft ready',{timeout:20000});await expect(planned.first().getByRole('link',{name:/Open draft/})).toBeVisible();
  await page.reload();await expect(page.getByLabel('Planned lesson 1 Difficulty',{exact:true})).toHaveValue('developing');await expect(page.getByLabel('Planned lesson 2 Page 2 activity',{exact:true})).toHaveValue('sort');await expect(planned.first()).toContainText('Draft ready');
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/ai-paths/generated-${testInfo.project.name}.png`,fullPage:true});

  // Once every lesson is generated, Publish sends them all to review and the path waits for the approvals.
  await page.getByRole('button',{name:'Generate all 3 lessons'}).click();await expect(planned.filter({hasText:'Creating the lesson…'})).toHaveCount(3);
  run('scripts/ai-worker.ts');
  await expect(planned.filter({hasText:'Draft ready'})).toHaveCount(4,{timeout:30000});
  await page.getByRole('button',{name:'Publish',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Lessons sent for review. The path publishes by itself once they are all approved.'})).toBeVisible();
  await expect(page.getByText('Waiting for its lessons',{exact:false})).toBeVisible();await expect(page.getByText('0 of 4 lessons approved.')).toBeVisible();
  await expect(planned.filter({hasText:'In review'})).toHaveCount(4);await expect(planned.first().getByRole('link',{name:/Review it/})).toHaveAttribute('href',/\/admin\/review\//);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await page.screenshot({path:`artifacts/ai-paths/waiting-${testInfo.project.name}.png`,fullPage:true});
  await page.getByRole('button',{name:'Stop waiting'}).click();await expect(page.getByRole('status').filter({hasText:'The path is no longer waiting to publish. Its lessons stay in review.'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Stop waiting'})).toHaveCount(0);await expect(planned.filter({hasText:'In review'})).toHaveCount(4);

  // The pilot keeps the path request with its plan and trace.
  await page.goto('/admin/ai/requests');await page.locator('.ai-request-list li').filter({hasText:'Learning path · 3 lessons'}).getByRole('link').click();
  await expect(page.getByRole('region',{name:'Learning path plan'})).toContainText('Lessons');await expect(page.getByRole('link',{name:'Open the path draft'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Trace'}).getByRole('row',{name:/Path plan/}).first()).toBeVisible();
});
