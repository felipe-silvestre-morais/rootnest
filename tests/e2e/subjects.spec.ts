import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';

const tag=randomUUID().slice(0,6).replace(/[0-9]/g,'x'),name=`Astronomy ${tag}`;const emails:string[]=[];
const ownerPool=async()=>{const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};return createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL});};
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
const fits=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
async function signUp(page:Page,request:APIRequestContext){
  const email=`subjects-${randomUUID()}@example.test`,password='A parent subjects password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Curious Parent',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  return email;
}
test.afterAll(async()=>{const owner=await ownerPool();try{
  const ids=(await owner.query('SELECT id FROM subject WHERE name ILIKE $1',[`%${tag}%`])).rows.map(row=>row.id);
  await owner.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);await owner.query('DELETE FROM subject_suggestion WHERE name ILIKE $1',[`%${tag}%`]);
  await owner.query('DELETE FROM topic WHERE subject_id=ANY($1)',[ids]);await owner.query('DELETE FROM subject WHERE id=ANY($1)',[ids]);
}finally{await owner.end();}});

test('cards show the subject with its picture; a parent suggests a subject and an administrator adds it',async({page,request},info)=>{
  test.setTimeout(120000);await page.emulateMedia({reducedMotion:'reduce'});const main=page.locator('#main-content');
  await page.goto('/explore');const card=main.locator('.lesson-card').first();
  await expect(card.locator('.subject-chip .subject-art')).toBeVisible();await expect(card.getByRole('button',{name:/Save/})).toHaveCount(0);
  await page.goto('/paths');await expect(main.locator('.path-card').first().locator('.subject-chip')).toBeVisible();await expect(main.locator('.path-card').first().getByRole('button',{name:/Save/})).toHaveCount(0);
  await mkdir('artifacts/subjects',{recursive:true});await page.goto('/explore');await expect(main.locator('.lesson-card').first()).toBeVisible();await main.locator('.lesson-card').first().scrollIntoViewIfNeeded();await page.screenshot({path:`artifacts/subjects/cards-${info.project.name}.png`});

  const email=await signUp(page,request);
  await page.goto('/explore');await main.locator('summary',{hasText:'All subjects'}).click();await main.getByRole('link',{name:'Suggest a new subject'}).click();await expect(page).toHaveURL(/\/suggest-subject/);
  await main.getByLabel('Subject').fill(name);await main.getByLabel(/What would you love to see/).fill('Stars, planets and the Moon for ages 8 to 11.');
  await main.getByRole('button',{name:'Suggest this subject'}).click();await expect(main.getByRole('status')).toHaveText(`Thank you! We will look at “${name}”.`);
  await expect(main.locator('.library-item').filter({hasText:name})).toContainText('Waiting for a decision');await axe(page);await fits(page);

  const owner=await ownerPool();try{await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email]);}finally{await owner.end();}
  await page.goto('/admin');const tool=main.getByRole('link',{name:/Subjects/});await expect(tool).toContainText('suggestion');await tool.click();
  const suggestion=main.locator('.suggestion-card').filter({hasText:name});await expect(suggestion).toContainText('Stars, planets and the Moon');
  await axe(page);await fits(page);await page.screenshot({path:`artifacts/subjects/overview-${info.project.name}.png`,fullPage:true});
  await suggestion.getByRole('link',{name:'Add this subject'}).click();await expect(page).toHaveURL(/\/admin\/subjects\/new\?suggestion=/);
  await expect(main.getByLabel('Subject name')).toHaveValue(name);await main.getByLabel('First topic').fill('The night sky');
  await main.getByText('Planet and stars',{exact:true}).click();await expect(main.getByRole('radio',{name:'Planet and stars'})).toBeChecked();
  await main.getByRole('button',{name:'Add subject'}).click();await expect(page).toHaveURL(/\/admin\/subjects\/[a-z0-9-]+\?added=1/);
  await expect(main.getByRole('heading',{name,level:1})).toBeVisible();await expect(main.locator('.topic-list')).toContainText('The night sky');
  await main.getByText('Leaf and flower',{exact:true}).click();await main.getByRole('button',{name:'Save illustration'}).click();await expect(main.getByText(/now uses “Leaf and flower”/)).toBeVisible();
  await main.getByLabel('New topic').fill('Planets');await main.getByRole('button',{name:'Add topic'}).click();await expect(main.locator('.topic-list')).toContainText('Planets');
  await axe(page);await fits(page);await page.screenshot({path:`artifacts/subjects/admin-${info.project.name}.png`,fullPage:true});
  await page.goto('/admin/subjects');await expect(main.locator('.subject-card').filter({hasText:name})).toContainText('Not in Explore yet · 2 topics');
  await page.goto('/suggest-subject');await expect(main.locator('.library-item').filter({hasText:name})).toContainText('Added to Rootnest');
});

test('lessons and paths share the same age, subject and made-by choices, with stacked path previews',async({page},info)=>{
  const main=page.locator('#main-content');await page.emulateMedia({reducedMotion:'reduce'});
  for(const url of ['/explore','/paths']){
    await page.goto(url);
    const menu=(label:string)=>main.locator('summary',{hasText:label}).click();
    await menu('All ages');await expect(main.getByRole('navigation',{name:"Choose your child's age"})).toBeVisible();await menu('All subjects');await expect(main.getByRole('navigation',{name:'Choose a subject'})).toBeVisible();
    await menu('Anyone');const madeBy=main.getByRole('navigation',{name:'Made by'});await expect(madeBy.locator('.made-by-icon')).toHaveCount(3);
    await madeBy.getByRole('link',{name:/Rootnest/}).click();await expect(page).toHaveURL(/from=rootnest/);
    await expect(main.getByRole('link',{name:'Remove By Rootnest'})).toBeVisible();
    await menu('All ages');await main.getByRole('navigation',{name:"Choose your child's age"}).getByRole('link',{name:'Age 6'}).click();await expect(page).toHaveURL(/age=6/);await expect(page).toHaveURL(/from=rootnest/);
    await expect(main.locator('summary',{hasText:'6 years'})).toBeVisible();await expect(main.getByRole('link',{name:'Remove Age 6'})).toBeVisible();
    await expect(main.locator('.card-ribbon.is-community')).toHaveCount(0);
  }
  // Rootnest work is labelled on every card.
  await page.goto('/explore');await expect(main.locator('.lesson-card.is-rootnest').first().locator('.card-ribbon.is-rootnest')).toHaveText('Made by Rootnest');
  // The first lessons are in view without scrolling, and the bar stays while scrolling.
  await page.setViewportSize({width:1280,height:720});await page.goto('/explore');expect(await main.locator('.lesson-card').first().evaluate(card=>card.getBoundingClientRect().top)).toBeLessThan(640);
  await page.mouse.wheel(0,900);await expect.poll(()=>main.locator('.filter-bar').evaluate(bar=>bar.getBoundingClientRect().top)).toBeLessThan(20);
  // One set of filters above the tabs: choices carry across, and the old address still works.
  await page.goto('/explore?age=6&from=rootnest');const tabs=main.getByRole('navigation',{name:'Lessons or learning paths'});await expect(tabs.locator('[aria-current=page]')).toContainText('Lessons');
  expect(await page.evaluate(()=>!!(document.querySelector('.filter-bar')!.compareDocumentPosition(document.querySelector('.resource-switch')!)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await tabs.getByRole('link',{name:/Learning paths/}).click();await expect(page).toHaveURL(/view=paths&age=6&from=rootnest/);await expect(tabs.locator('[aria-current=page]')).toContainText('Learning paths');await expect(main.getByRole('link',{name:'Remove By Rootnest'})).toBeVisible();await expect(main.locator('.path-card').first()).toBeVisible();await expect(main.locator('.lesson-card')).toHaveCount(0);
  await page.goto('/paths?from=rootnest');await expect(page).toHaveURL(/explore\?view=paths&from=rootnest/);
  await page.goto('/paths');const stack=main.locator('.path-stack-pages.has-3').first();await expect(stack.locator('.path-stack-page')).toHaveCount(3);
  await mkdir('artifacts/explore',{recursive:true});await stack.scrollIntoViewIfNeeded();await expect.poll(()=>stack.locator('img').evaluateAll(images=>images.every(image=>(image as HTMLImageElement).naturalWidth>0))).toBe(true);await page.screenshot({path:`artifacts/explore/paths-${info.project.name}.png`});
});
