import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';
import {lessonPath} from '../../src/features/catalogue/filters';
import {publishCatalogueFixtures} from './catalogue-fixtures';

const tag=randomUUID().slice(0,8),title=`Star counting ${tag}`;
let fixtures:Awaited<ReturnType<typeof publishCatalogueFixtures>>;const emails:string[]=[];
async function ownerPool(){const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};return createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL});}
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
const fits=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
async function signUp(page:Page,request:APIRequestContext,name:string){
  const email=`community-${randomUUID()}@example.test`,password='A parent review password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name,email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  return email;
}
test.beforeAll(async()=>{fixtures=await publishCatalogueFixtures([{title,subject:'science',ageMin:6,ageMax:9}]);});
test.afterAll(async()=>{const pool=await ownerPool();try{await pool.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);}finally{await pool.end();await fixtures?.cleanup();}});

test('a parent rates, comments and reports; a moderator decides the report and sees beta readiness',async({page,request},info)=>{
  test.setTimeout(120000);
  const lesson=fixtures.lessons[0],href=lessonPath(lesson.title,lesson.lessonId);
  await page.goto(href);
  const section=page.getByRole('region',{name:'What parents say'});
  await expect(section.getByText('No ratings yet',{exact:false})).toBeVisible();
  await expect(section.getByRole('link',{name:'Sign in to rate'})).toBeVisible();

  await signUp(page,request,'Review Parent');
  await page.goto(href);
  await section.getByRole('radio',{name:/4 stars/}).check({force:true});
  await section.getByLabel(/A few words for other parents/).fill('We counted stars on the ceiling afterwards.');
  await section.getByRole('button',{name:'Save my rating'}).click();
  await expect(section.getByRole('status')).toHaveText('Thank you! Your rating is saved.');
  await expect(section.getByText('1 rating',{exact:true})).toBeVisible();
  await expect(section.locator('.review-text',{hasText:'We counted stars on the ceiling afterwards.'})).toBeVisible();
  await section.getByLabel(/A few words for other parents/).fill('Lovely. More ideas at www.example.com');
  await section.getByRole('button',{name:'Update my rating'}).click();
  await expect(section.getByRole('status')).toContainText('after a quick check');
  await expect(section.getByText('Your comment is waiting for a quick check.')).toBeVisible();

  await section.getByText(/Report a problem with this lesson/).click();
  await section.getByLabel('A printing or download problem').check();
  await section.getByLabel(/What did you notice/).fill(`The square printed off-centre on ${test.info().project.name}.`);
  await section.getByRole('button',{name:'Send report'}).click();
  await expect(section.getByText('Thank you. A Entrello moderator will look at this soon.')).toBeVisible();
  await axe(page);await fits(page);
  await mkdir('artifacts/spec-14',{recursive:true});await page.screenshot({path:`artifacts/spec-14/lesson-${info.project.name}.png`,fullPage:true});
  await page.goto('/admin/moderation');await expect(page).toHaveURL(/account$/);
  const exported=await(await page.request.get('/api/account/export')).json();
  expect(exported.ratings).toHaveLength(1);expect(exported.reports).toHaveLength(1);

  const email=emails.at(-1)!,pool=await ownerPool();await pool.query("UPDATE app_profile SET role='moderator' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email]);await pool.end();
  await page.goto('/admin/moderation');
  const report=page.locator('.moderation-item').filter({hasText:`The square printed off-centre on ${test.info().project.name}.`});
  await expect(report).toContainText('A printing or download problem');
  const held=page.locator('.moderation-item').filter({hasText:'Lovely. More ideas at www.example.com'});
  await held.getByRole('button',{name:'Publish comment'}).click();await expect(held.getByRole('status')).toHaveText('Comment published.');
  await report.getByLabel('Decision note').fill('Reprinted fine at actual size; added a printing tip.');
  await report.getByRole('button',{name:'Resolve'}).click();await expect(report.getByRole('status')).toHaveText('Report resolved.');
  await page.reload();await axe(page);await fits(page);
  await page.screenshot({path:`artifacts/spec-14/moderation-${info.project.name}.png`,fullPage:true});
  // Moderators get the control centre without the admin-only tools.
  await page.goto('/explore');await expect(page.locator('#main-navigation a[href="/admin"]')).toBeAttached();
  await page.goto('/admin');await expect(page.getByRole('heading',{name:'Control centre',level:1})).toBeVisible();
  await expect(page.locator('#main-content').getByRole('link',{name:/Moderation/})).toBeVisible();await expect(page.locator('#main-content').getByRole('link',{name:/Lesson Studio/})).toHaveCount(0);
  await axe(page);await fits(page);await mkdir('artifacts/admin',{recursive:true});await page.screenshot({path:`artifacts/admin/control-centre-moderator-${info.project.name}.png`,fullPage:true});
  await page.goto('/admin/beta');
  await expect(page.getByRole('heading',{name:'Beta readiness',level:1})).toBeVisible();
  await expect(page.getByRole('region',{name:'Daily totals'})).toContainText('Ratings saved');
  await axe(page);await fits(page);
  await mkdir('artifacts/spec-15',{recursive:true});await page.screenshot({path:`artifacts/spec-15/beta-${info.project.name}.png`,fullPage:true});
  await page.goto(href);await expect(section.locator('.review-text',{hasText:'Lovely. More ideas at www.example.com'})).toBeVisible();
});

test('search engines are kept out until launch, and a readiness probe answers',async({request})=>{
  expect(await(await request.get('/robots.txt')).text()).toContain('Disallow: /');
  const sitemap=await(await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(lessonPath(fixtures.lessons[0].title,fixtures.lessons[0].lessonId));
  expect(await(await request.get('/api/health/ready')).json()).toEqual({status:'ok'});
  const page=await(await request.get(lessonPath(fixtures.lessons[0].title,fixtures.lessons[0].lessonId))).text();
  expect(page).toContain('"@type":"LearningResource"');expect(page).toContain('noindex');
});
