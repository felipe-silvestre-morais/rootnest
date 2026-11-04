import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import {mkdir,readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';
import {withContentActor} from '../../src/server/db/content-context';
import {approveForTest} from '../integration/editorial-helpers';

const tag=randomUUID().slice(0,8),title=`Leaf rubbing ${tag}`,creator=`Leafy ${tag}`,moderator=`contrib-mod-${randomUUID()}`;const emails:string[]=[];
const env=async()=>({...parseEnv(await readFile('.env.local','utf8')),...process.env});
const ownerPool=async()=>{const e=await env();return createPool({...e,DATABASE_URL:e.MIGRATION_DATABASE_URL});};
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
const fits=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
async function signUp(page:Page,request:APIRequestContext){
  const email=`contrib-${randomUUID()}@example.test`,password='A parent contribution password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Contributing Parent',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
}
test.beforeAll(async()=>{const owner=await ownerPool();try{await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[moderator,`${moderator}@example.test`]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);}finally{await owner.end();}});
// Published lessons stay after account deletion (rights pass to Rootnest), so the test removes its own.
test.afterAll(async()=>{const owner=await ownerPool();try{
  await owner.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);
  const lessons=(await owner.query('SELECT DISTINCT lesson_id FROM lesson_revision WHERE title LIKE $1',[`%${tag}%`])).rows.map(row=>row.lesson_id);
  const assets=(await owner.query('SELECT p.asset_id FROM lesson_page p JOIN lesson_revision r ON r.id=p.revision_id WHERE r.lesson_id=ANY($1)',[lessons])).rows.map(row=>row.asset_id);
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessons]);await owner.query('DELETE FROM media_asset WHERE id=ANY($1)',[assets]);await owner.query('DELETE FROM auth_user WHERE id=$1',[moderator]);
}finally{await owner.end();}});

test('a parent makes and submits a lesson, an editor publishes it, and it is credited to their creator name',async({page,request},info)=>{
  test.setTimeout(150000);const main=page.locator('#main-content');await page.emulateMedia({reducedMotion:'reduce'});
  await signUp(page,request);
  await page.goto('/my-lessons');await expect(main.getByRole('heading',{name:'Share something you made'})).toBeVisible();await axe(page);
  await main.getByRole('link',{name:'Make a lesson'}).first().click();await expect(page).toHaveURL(/\/my-lessons\/new/);
  await main.getByLabel('Lesson title',{exact:true}).fill(title);await main.getByLabel('Summary',{exact:true}).fill('Make rubbings of leaves you find.');await main.getByLabel('Topic',{exact:true}).selectOption({index:1});
  await main.getByLabel('Learning goals',{exact:true}).fill('Notice leaf shapes\nCompare leaf edges');await main.getByLabel('Parent guidance',{exact:true}).fill('Collect a few leaves first and use the side of a crayon.');await main.getByLabel('Tags',{exact:true}).fill('leaves');await main.getByLabel('Tags',{exact:true}).press('Enter');await expect(main.getByRole('button',{name:'Remove tag leaves'})).toBeVisible();
  await main.getByRole('region',{name:'Page 1',exact:true}).getByRole('radio',{name:/I made it myself/}).check();
  await main.getByLabel('Page 1 file',{exact:true}).setInputFiles({name:'leaves.png',mimeType:'image/png',buffer:await sharp({create:{width:1240,height:1754,channels:3,background:'#e8f7f0'}}).png().toBuffer()});
  await main.getByRole('button',{name:'Upload page 1',exact:true}).click();await expect(main.getByRole('status')).toContainText('Page 1 uploaded');
  await main.getByLabel('Page 1 description',{exact:true}).fill('A page with five leaf outlines to rub with crayons');
  await main.getByRole('button',{name:'Save draft'}).click();await expect(page).toHaveURL(/\/my-lessons\/[0-9a-f-]{36}\?saved=1/);
  await expect(main.getByText('Draft saved. Only you and Rootnest admins can see it until you submit it.')).toBeVisible();
  await main.locator('.studio-toolbar').getByRole('button',{name:'Submit for review'}).click();
  const terms=main.locator('.contribution-terms');await expect(terms).toContainText('all rights in it pass to Rootnest');
  await expect(terms.getByRole('button',{name:'Submit for review'})).toBeDisabled();
  await terms.getByLabel(/I made these pages/).check();await terms.getByLabel(/rights in this lesson pass to Rootnest/).check();
  await axe(page);await terms.getByRole('button',{name:'Submit for review'}).click();
  await expect(main.getByText(/Submitted\. A Rootnest editor will review it/)).toBeVisible();
  const revisionId=new URL(page.url()).pathname.split('/').at(-1)!;

  await page.goto('/my-lessons');const item=main.locator('.library-shelf-item').filter({hasText:title});await expect(item).toContainText('Waiting for review');
  await axe(page);await fits(page);await mkdir('artifacts/spec-20',{recursive:true});await page.screenshot({path:`artifacts/spec-20/my-lessons-${info.project.name}.png`,fullPage:true});

  const pool=createPool(await env());try{await withContentActor(pool,moderator,client=>approveForTest(client,revisionId));}finally{await pool.end();}
  await page.reload();await expect(item).toContainText('Published in Explore');
  await page.goto('/account');const card=main.locator('#creator-name');
  await card.getByLabel('Name shown to families').fill(creator);await card.getByLabel(/Show this name/).check();await card.getByRole('button',{name:'Save creator name'}).click();
  await expect(card.getByRole('status')).toHaveText('Saved. Your creator name is public.');await axe(page);
  await page.goto('/my-lessons');await item.getByRole('link',{name:'See it in Explore'}).click();
  await expect(main.locator('.trust-note')).toContainText(`Made by ${creator} and checked by a Rootnest editor`);
  await main.locator('.trust-note').getByRole('link',{name:creator}).click();await expect(page).toHaveURL(/\/creators\/leafy-/);
  await expect(main.getByRole('heading',{name:creator,level:1})).toBeVisible();await expect(main.getByRole('link',{name:title})).toBeVisible();
  await axe(page);await fits(page);await page.screenshot({path:`artifacts/spec-20/creator-${info.project.name}.png`,fullPage:true});
  const exported=await(await page.request.get('/api/account/export')).json();
  expect(exported.contributionAgreements).toHaveLength(1);expect(exported.creatorProfile.name).toBe(creator);
});
