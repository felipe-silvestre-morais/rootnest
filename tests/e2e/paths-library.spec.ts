import {randomUUID} from 'node:crypto';
import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';
import {publishCatalogueFixtures} from './catalogue-fixtures';
const tag=randomUUID().slice(0,8),title=`Shape adventure ${tag}`;
let fixtures:Awaited<ReturnType<typeof publishCatalogueFixtures>>,email='',pathId='';
async function ownerPool(){const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};return createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL});}
test.beforeAll(async()=>{fixtures=await publishCatalogueFixtures([{title:`First step ${tag}`,subject:'maths',ageMin:3,ageMax:13},{title:`Next step ${tag}`,subject:'science',ageMin:3,ageMax:13}]);});
test.afterAll(async()=>{const pool=await ownerPool();try{if(pathId){await pool.query('ALTER TABLE path_revision DISABLE TRIGGER USER');try{await pool.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=$1",[pathId]);}finally{await pool.query('ALTER TABLE path_revision ENABLE TRIGGER USER');}await pool.query('DELETE FROM learning_path WHERE id=$1',[pathId]);}if(email)await pool.query('DELETE FROM auth_user WHERE email=$1',[email]);}finally{await pool.end();await fixtures?.cleanup();}});
test('admin publishes a pinned path and a parent saves, opens and removes library resources',async({page,request},info)=>{
  test.setTimeout(90000);email=`paths-browser-${randomUUID()}@example.test`;const password='A parent path password 123!';
  await page.goto('/library');await expect(page).toHaveURL(/sign-in/);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Path Parent',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  const pool=await ownerPool();await pool.query("UPDATE app_profile SET role='admin' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email]);await pool.end();
  await page.goto('/admin/paths/new?manual=1');await page.getByLabel('Path title',{exact:true}).fill(title);await page.getByLabel('Learning goal',{exact:true}).fill('Discover everyday shapes together');await page.getByLabel('Oldest age',{exact:true}).selectOption('13');
  await page.getByRole('button',{name:'Add existing lessons'}).click();const picker=page.getByRole('dialog',{name:'Add existing lessons'});
  for(const lesson of fixtures.lessons){await picker.getByLabel('Search words').fill(lesson.title);await picker.getByRole('button',{name:`Add ${lesson.title}`,exact:true}).click();await expect(picker.getByRole('button',{name:`${lesson.title} is in the path`})).toBeVisible();}
  await picker.getByRole('button',{name:'Done'}).click();
  await page.getByRole('button',{name:'Move lesson 2 up',exact:true}).click();await page.getByLabel('Tags',{exact:true}).fill(`trail ${tag}`);await page.getByLabel('Tags',{exact:true}).press('Enter');await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page).toHaveURL(/admin\/paths\/[0-9a-f-]{36}/);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await page.getByRole('button',{name:'Publish',exact:true}).click();await expect(page.getByRole('status')).toContainText('Path published');await expect(page.getByRole('button',{name:'Unpublish',exact:true})).toBeVisible();
  const row=await(await page.request.get(`/api/admin/paths/${new URL(page.url()).pathname.split('/').at(-1)}`)).json();pathId=row.pathId;
  const asParent=await ownerPool();await asParent.query("UPDATE app_profile SET role='parent' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email]);await asParent.end();
  await page.goto('/paths');await page.getByRole('link',{name:new RegExp(title)}).click();await expect(page.locator('.path-trail li').first()).toContainText(fixtures.lessons[1].title);await expect(page.locator('.path-trail .trail-stone')).toHaveText(['Lesson 1','Lesson 2']);
  // Header: same-height actions, no adapt button, no total time, and a working tag link and share button.
  const heights=await page.locator('.resource-actions .button').evaluateAll(items=>items.map(item=>item.getBoundingClientRect().height));expect(heights.length).toBeGreaterThan(2);expect(new Set(heights).size).toBe(1);
  await expect(page.getByText(/altogether/)).toHaveCount(0);
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);await page.evaluate(()=>Object.defineProperty(navigator,'share',{value:undefined,configurable:true}));await page.getByRole('button',{name:'Share this path'}).click();await expect(page.getByRole('button',{name:'Link copied'})).toBeVisible();expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(page.url());
  const pathUrl=page.url();await page.locator('.lesson-tags a',{hasText:`trail ${tag}`}).click();await expect(page).toHaveURL(/view=paths&tag=/);await expect(page.locator('.active-tag')).toBeVisible();await expect(page.getByRole('link',{name:new RegExp(title)})).toBeVisible();
  await page.goto(`/paths?q=${tag}`);await expect(page.getByRole('link',{name:new RegExp(title)})).toBeVisible();await page.goto(pathUrl);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('path.png'),fullPage:true});
  await page.getByRole('button',{name:'Save path',exact:true}).click();await expect(page.getByRole('button',{name:'Saved to My Library',exact:true})).toBeVisible();
  await page.locator('.path-trail li').first().getByRole('link').click();await expect(page).toHaveURL(new RegExp(`/lesson-revisions/${fixtures.lessons[1].revisionId}`));await expect(page.getByRole('heading',{name:'Part of this learning path'})).toBeVisible();await expect(page.locator('.lesson-more .path-card')).toContainText(title);await page.getByRole('button',{name:'Save lesson',exact:true}).click();await expect(page.getByRole('button',{name:'Saved to My Library',exact:true})).toBeVisible();
  await page.goto('/library');await expect(page.locator('.library-shelf-item')).toHaveCount(1);
  // Two sections, each split into lessons and paths on the shared cards.
  const sections=page.getByRole('navigation',{name:'My Library sections'});await expect(sections.locator('[aria-current=page]')).toContainText('Saved');const tabs=page.getByRole('navigation',{name:'Lessons or learning paths'}),showPaths=()=>tabs.getByRole('link',{name:/Learning paths/}).click(),showLessons=()=>tabs.getByRole('link',{name:/^Lessons/}).click();
  await expect(tabs.locator('[aria-current=page]')).toContainText('Lessons');await expect(page.locator('.lesson-card')).toHaveCount(1);await expect(page.locator('.path-card')).toHaveCount(0);await showPaths();await expect(page).toHaveURL(/type=path/);await expect(page.locator('.path-card')).toHaveCount(1);await expect(page.locator('.lesson-card')).toHaveCount(0);
  await sections.getByRole('link',{name:/Made by you/}).click();await expect(page).toHaveURL(/section=made/);await expect(page.getByRole('heading',{name:'Share something you made'})).toBeVisible();await showPaths();await expect(page.getByRole('heading',{name:'Your first path is waiting'})).toBeVisible();await sections.getByRole('link',{name:/Saved/}).click();await expect(page.locator('.library-shelf-item')).toHaveCount(1);
 expect((await page.request.get('/api/admin/paths')).status()).toBe(403);
  expect((await page.request.post('/api/library',{headers:{origin:'https://untrusted.example'},data:{kind:'lesson',id:fixtures.lessons[0].revisionId}})).status()).toBe(403);
  const exported=await(await page.request.get('/api/account/export')).json();expect(exported.savedLessons).toHaveLength(1);expect(exported.savedPaths).toHaveLength(1);
  await fixtures.retire(fixtures.lessons[1].revisionId);await page.reload();
  await expect(page.getByText('Retired from Explore · still available in your library',{exact:true})).toHaveCount(1);await showPaths();await expect(page.getByText('Retired from Explore · still available in your library',{exact:true})).toHaveCount(1);
  expect((await page.request.get(`/api/lessons/${fixtures.lessons[1].revisionId}/download?format=pdf`)).status()).toBe(200);
  expect((await request.get(`/api/lessons/${fixtures.lessons[1].revisionId}/download?format=pdf`)).status()).toBe(404);
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('library.png'),fullPage:true});
  await page.getByRole('button',{name:`Remove ${title} from library`,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Remove',exact:true}).click();await expect(page.getByRole('heading',{name:'No saved paths yet'})).toBeVisible();await showLessons();await page.getByRole('button',{name:`Remove ${fixtures.lessons[1].title} from library`,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Remove',exact:true}).click();await expect(page.getByRole('heading',{name:'Make room for a little discovery'})).toBeVisible();
  expect((await page.request.get(`/api/lessons/${fixtures.lessons[1].revisionId}/download?format=pdf`)).status()).toBe(404);
});
