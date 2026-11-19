import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';
import {lessonPath} from '../../src/features/catalogue/filters';
import {publishCatalogueFixtures} from './catalogue-fixtures';

// A free parent meets a Premium lesson, subscribes through the mock checkout, then cancels.
const tag=randomUUID().slice(0,8),title=`Rainbow prisms ${tag}`;
let fixtures:Awaited<ReturnType<typeof publishCatalogueFixtures>>;const emails:string[]=[];
const env=async()=>({...parseEnv(await readFile('.env.local','utf8')),...process.env});
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
const fits=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
async function signUp(page:Page,request:APIRequestContext){
  const email=`premium-${randomUUID()}@example.test`,password='A parent premium password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Premium Parent',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
}
test.beforeAll(async()=>{fixtures=await publishCatalogueFixtures([{title,subject:'science',ageMin:5,ageMax:9,premium:true,pageCount:2}]);});
test.afterAll(async()=>{const e=await env(),owner=createPool({...e,DATABASE_URL:e.MIGRATION_DATABASE_URL});
  try{await owner.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);}finally{await owner.end();await fixtures?.cleanup();}});

test('free parent upgrades and cancels',async({page,request})=>{
  test.setTimeout(120000);const main=page.locator('#main-content'),lesson=fixtures.lessons[0],href=lessonPath(lesson.title,lesson.lessonId);
  await signUp(page,request);
  const locked=async()=>{
    await page.goto(href);await expect(main.getByRole('heading',{name:'This is a Premium lesson.'})).toBeVisible();
    await expect(main.getByRole('link',{name:'Print lesson'})).toHaveCount(0);await expect(main.locator('.locked-sheet')).toHaveCount(1);
    await expect(main.getByText('Answers will vary.')).toHaveCount(0);
  };
  await locked();await axe(page);await fits(page);

  await page.goto('/pricing');await expect(main.getByRole('heading',{name:'Learn together, your way.'})).toBeVisible();
  await main.getByRole('button',{name:/Monthly/}).click();await expect(main.locator('.is-featured .plan-price')).toContainText('€6.99');
  await main.getByRole('button',{name:/Yearly/}).click();await expect(main.locator('.is-featured .plan-price')).toContainText('€59');
  await expect(main.getByRole('button',{name:'Coming soon'})).toBeDisabled();await axe(page);await fits(page);
  await main.getByRole('link',{name:'Go Premium'}).click();await expect(page).toHaveURL(/\/pricing\/checkout\?interval=year/);
  await expect(main.getByText('Test mode: no payment is taken.')).toBeVisible();await axe(page);
  await main.getByRole('button',{name:'Confirm'}).click();
  await expect(page).toHaveURL(/\/account\?subscribed=1/);await expect(main.getByRole('status').filter({hasText:'Welcome to Premium. Everything is open.'})).toBeVisible();
  await expect(main.getByText(/Premium · yearly · renews on/)).toBeVisible();

  await page.goto(href);await expect(main.getByRole('link',{name:'Print lesson'})).toBeVisible();await expect(main.locator('.locked-sheet')).toHaveCount(0);
  await expect(main.getByText('Answers will vary.')).toBeVisible();
  await page.goto('/pricing');await expect(main.locator('.is-featured')).toContainText('Your plan');
  await page.goto('/pricing/checkout?interval=month');await expect(page).toHaveURL(/\/account$/);

  await main.getByRole('button',{name:'Cancel Premium'}).click();
  const dialog=page.getByRole('dialog',{name:'Cancel Premium?'});await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'Cancel Premium'}).click();
  await expect(main.getByRole('status').filter({hasText:"Premium cancelled. You're on the free plan."})).toBeVisible();await expect(main.getByText('Free plan',{exact:true})).toBeVisible();
  await locked();
});
