import {randomUUID} from 'node:crypto';
import {expect,test,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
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
    // Approved history is frozen; the local test owner unfreezes its own lesson before erasing the account.
    const user=(await pool.query('SELECT id FROM auth_user WHERE email=$1',[cleanupEmail])).rows[0]?.id;
    if(user){
      await pool.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
      try{await pool.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=$1)",[user]);}finally{await pool.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
      await pool.query('DELETE FROM auth_user WHERE id=$1',[user]);
    }
    await cleanupMedia(pool,store);
  }finally{await pool.end();store.close();cleanupEmail='';}
});
function operator(email:string,role:string){execFileSync(process.execPath,['--env-file-if-exists=.env.local','--import','tsx','scripts/set-account-role.ts',email,role],{cwd:process.cwd(),stdio:'pipe'});}
const accessible=async(page:Page)=>{
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
};

test('an editor submits a lesson, a reviewer requests changes, approves with checklist and sources, then unpublishes and withdraws it',async({page,request},testInfo)=>{
  test.setTimeout(120000);
  const email=`editorial-${randomUUID()}@example.test`,password='A creative parent password 123!',title=`Circles at home ${randomUUID().slice(0,6)}`;cleanupEmail=email;
  page.on('dialog',dialog=>dialog.accept());
  const registered=await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Editor',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});expect(registered.status()).toBe(200);
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  await page.goto('/admin/review');await expect(page).toHaveURL(/account/);
  operator(email,'admin');
  await page.goto('/admin/lessons/new?manual=1');
  await page.getByLabel('Lesson title',{exact:true}).fill(title);
  await page.getByLabel('Topic',{exact:true}).click();await page.locator('.topic-picker li').first().click();await page.getByLabel('Summary',{exact:true}).fill('Find circles at home.');
  await page.getByLabel('Learning goals',{exact:true}).fill('Find circles in everyday objects');
  await page.getByLabel('Parent guidance',{exact:true}).fill('Walk around the kitchen and point at round things together.');
  await page.getByLabel('Tags',{exact:true}).fill('circles');await page.getByLabel('Tags',{exact:true}).press('Enter');
  const artwork=await sharp({create:{width:1240,height:1754,channels:3,background:'#fff8e6'}}).composite([{input:await sharp({create:{width:600,height:600,channels:3,background:'#2b304b'}}).png().toBuffer(),gravity:'centre'}]).png().toBuffer();
  await page.getByRole('region',{name:'Page 1',exact:true}).getByRole('radio',{name:/I made it myself/}).check();
  await page.getByLabel('Page 1 file',{exact:true}).setInputFiles({name:'circles.png',mimeType:'image/png',buffer:artwork});
  await page.getByRole('button',{name:'Upload page 1',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Page 1 uploaded'})).toBeVisible();
  await page.getByLabel('Page 1 description',{exact:true}).fill('A worksheet with a large circle to trace');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page).toHaveURL(/admin\/lessons\/[0-9a-f-]{36}\?saved=1$/);
  const id=new URL(page.url()).pathname.split('/').at(-1)!;
  await page.getByRole('button',{name:'Submit for review'}).click();
  await expect(page.getByText('Waiting for editorial review.')).toBeVisible();
  await expect(page.getByLabel('Lesson title',{exact:true})).toBeDisabled();

  await page.goto('/admin/review');
  await expect(page.getByRole('region',{name:/Waiting for review/})).toContainText(title);
  await accessible(page);
  await page.getByRole('region',{name:/Waiting for review/}).getByRole('link',{name:title}).click();await expect(page).toHaveURL(new RegExp(`/admin/review/${id}$`));
  await expect(page.getByRole('img',{name:/Page 1: A worksheet/})).toBeVisible();
  await expect(page.getByRole('region',{name:'Page rights'})).toContainText('Original work');
  await page.getByRole('button',{name:'Approve'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Confirm every checklist item'})).toBeVisible();
  await page.getByRole('button',{name:'Request changes'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Explain the decision'})).toBeVisible();
  await page.getByLabel('Note to the author').fill('Please add a second round object to the guidance.');
  await page.getByRole('button',{name:'Request changes'}).click();
  await expect(page.getByRole('status').filter({hasText:'Changes requested'})).toBeVisible();

  await page.goto(`/admin/lessons/${id}`);
  await expect(page.getByText('A reviewer asked for changes:').filter({visible:true})).toBeVisible();
  await page.getByLabel('Parent guidance',{exact:true}).fill('Walk around the kitchen and point at plates and clocks together.');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Draft saved'})).toBeVisible();
  await page.getByRole('button',{name:'Submit for review'}).click();await expect(page.getByText('Waiting for editorial review.')).toBeVisible();

  await page.goto(`/admin/review/${id}`);
  await page.getByLabel('Source',{exact:true}).fill('Early years maths guidance on 2D shapes');
  await page.getByLabel('Link (optional)').fill('https://example.org/shapes');
  await page.getByRole('button',{name:'Add source'}).click();await expect(page.getByRole('status').filter({hasText:'Source added'})).toBeVisible();
  for(const box of await page.getByRole('group',{name:'Quality checklist'}).getByRole('checkbox').all()) await box.check();
  await page.getByRole('button',{name:'Approve'}).click();
  await expect(page.getByRole('status').filter({hasText:'Approved and published.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Published',level:2})).toBeVisible();
  const history=page.getByRole('region',{name:'History'});
  await expect(history).toContainText('Approved and published');await expect(history).toContainText('Self-review');await expect(history).toContainText('Early years maths guidance');
  await expect(history).toContainText('“Please add a second round object to the guidance.”');
  expect((await request.get(`/api/lessons/${id}/download?format=pdf`)).status()).toBe(200);
  await accessible(page);
  await mkdir('artifacts/spec-10',{recursive:true});
  await page.screenshot({path:`artifacts/spec-10/review-${testInfo.project.name}.png`,fullPage:true});

  await page.getByRole('button',{name:'Unpublish'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Explain the decision'})).toBeVisible();
  await page.getByLabel('Reason to unpublish').fill('Holding back until the autumn collection.');
  await page.getByRole('button',{name:'Unpublish'}).click();
  await expect(page.getByRole('heading',{name:'Approved, not published',level:2})).toBeVisible();
  expect((await request.get(`/api/lessons/${id}/download?format=pdf`)).status()).toBe(404);
  await page.getByRole('button',{name:'Publish'}).click();await expect(page.getByRole('heading',{name:'Published',level:2})).toBeVisible();
  await page.getByText('Withdraw this lesson').click();
  await page.getByLabel('Why').selectOption('factual');
  await page.getByLabel('What is wrong').fill('The circle count on page 1 is wrong.');
  await page.getByRole('button',{name:'Withdraw lesson'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Withdraw lesson'}).click();
  await expect(page.getByRole('heading',{name:'Withdrawn',level:2})).toBeVisible();
  expect((await request.get(`/api/lessons/${id}/download?format=pdf`)).status()).toBe(404);
  await expect(history).toContainText('Factual error');
  await page.goto('/admin/review');
  await expect(page.getByRole('region',{name:/Withdrawn/})).toContainText(title);
  await page.screenshot({path:`artifacts/spec-10/queue-${testInfo.project.name}.png`,fullPage:true});
  // Staff tools live in the admin control centre, apart from the parent account.
  await page.goto('/account');await expect(page.getByRole('link',{name:'Open review queue'})).toHaveCount(0);await page.getByRole('link',{name:'Open the control centre'}).click();
  await expect(page.getByRole('heading',{name:'Control centre',level:1})).toBeVisible();await expect(page.locator('#main-content').getByRole('link',{name:/Editorial review/})).toBeVisible();
  await expect(page.locator('#main-content').getByRole('link',{name:/Lesson Studio/})).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await mkdir('artifacts/admin',{recursive:true});await page.screenshot({path:`artifacts/admin/control-centre-admin-${testInfo.project.name}.png`,fullPage:true});
});
