import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';
import {lessonPath,slugify} from '../../src/features/catalogue/filters';
import {createPath,decidePath} from '../../src/server/paths/service';
const pathHref=(title:string,id:string)=>`/paths/${slugify(title)}-${id}`;
import {publishCatalogueFixtures} from './catalogue-fixtures';

const tag=randomUUID().slice(0,8),titles=[`Leaf hunt ${tag}`,`Cloud shapes ${tag}`,`Puddle science ${tag}`],pathTitle=`Outdoor wonders ${tag}`,admin=`plans-admin-${randomUUID()}`;
let fixtures:Awaited<ReturnType<typeof publishCatalogueFixtures>>,curated:{pathId:string;revisionId:string};const emails:string[]=[];
const env=async()=>({...parseEnv(await readFile('.env.local','utf8')),...process.env});
const ownerPool=async()=>{const e=await env();return createPool({...e,DATABASE_URL:e.MIGRATION_DATABASE_URL});};
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
const fits=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
async function signUp(page:Page,request:APIRequestContext){
  const email=`plans-${randomUUID()}@example.test`,password='A parent planning password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Planning Parent',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
}
test.beforeAll(async()=>{
  fixtures=await publishCatalogueFixtures(titles.map(title=>({title,subject:'science' as const,ageMin:4,ageMax:9})));
  const owner=await ownerPool(),pool=createPool(await env());
  try{
    await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[admin,`${admin}@example.test`]);await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
    curated=await createPath(pool,admin,{tags:['nature'],title:pathTitle,description:'Notice nature outside',subjectId:'science',ageMin:4,ageMax:9,goal:'Notice changes in nature',prerequisites:[],revisionIds:fixtures.lessons.slice(0,2).map(lesson=>lesson.revisionId)});
    await decidePath(pool,admin,curated.revisionId,{action:'publish',checklist:{sequence:true,ageFit:true,goal:true}});
  }finally{await owner.end();await pool.end();}
});
test.afterAll(async()=>{const owner=await ownerPool();try{
  await owner.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);
  if(curated){await owner.query('ALTER TABLE path_revision DISABLE TRIGGER USER');try{await owner.query("UPDATE path_revision SET approved_at=null,status='draft',visibility='private' WHERE path_id=$1",[curated.pathId]);}finally{await owner.query('ALTER TABLE path_revision ENABLE TRIGGER USER');}
    await owner.query("DELETE FROM learning_path WHERE id=$1 OR (kind='parent' AND adapted_from_path_id=$1)",[curated.pathId]);}
  await owner.query('DELETE FROM auth_user WHERE id=$1',[admin]);
}finally{await owner.end();await fixtures?.cleanup();}});

test('a parent adds a child, adapts and reorders a path, and plans lessons with undo',async({page,request},info)=>{
  test.setTimeout(150000);const main=page.locator('#main-content');page.on('dialog',dialog=>void dialog.accept());
  await page.goto('/plan');await expect(page.getByRole('heading',{name:'Sign in to make a plan'})).toBeVisible();
  await signUp(page,request);
  await page.goto('/plan');await expect(page.getByRole('heading',{name:'Add your first child'})).toBeVisible();
  await expect(main.getByText('Only a nickname, a learning age and a card colour.')).toBeVisible();
  await main.getByLabel('Nickname').fill('Mia');await main.getByRole('group',{name:'Learning age'}).getByText('6',{exact:true}).click();await main.getByText('Peach',{exact:true}).click();
  await main.getByRole('button',{name:'Add child'}).click();await expect(main.getByText('I understand what Rootnest keeps')).toBeVisible();
  await main.getByLabel(/I understand what Rootnest keeps/).check();await main.getByRole('button',{name:'Add child'}).click();
  await expect(page).toHaveURL(/\/plan\/[0-9a-f-]{36}\?added=1/);await expect(main.getByText('Mia is added. Their first plan is ready.')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Nothing in this plan yet'})).toBeVisible();await axe(page);await fits(page);

  // Paths are built from the library, so save the extra lesson first.
  const extra=fixtures.lessons[2];await page.goto(lessonPath(extra.title,extra.lessonId));await main.getByRole('button',{name:'Save lesson'}).click();await expect(main.getByRole('button',{name:'Saved to My Library'})).toBeVisible();
  await page.goto('/my-paths/new');await expect(main.getByRole('radio',{name:/Science/})).toBeChecked();
  await expect(main.getByRole('region',{name:'Your saved Science lessons'})).toContainText(titles[2]);await axe(page);await fits(page);
  await mkdir('artifacts/spec-16',{recursive:true});await page.screenshot({path:`artifacts/spec-16/new-path-${info.project.name}.png`,fullPage:true});
  await page.goto(pathHref(pathTitle,curated.pathId));await expect(main.getByRole('button',{name:'Adapt this path'})).toHaveCount(0);
  // The button is parked for now; adapting itself still works.
  const adapted=await(await page.request.post('/api/my-paths',{headers:{origin:'http://127.0.0.1:3000'},data:{fromRevisionId:curated.revisionId}})).json();await page.goto(`/my-paths/${adapted.pathId}?adapted=1`);await expect(page.getByRole('status').filter({hasText:'Your own copy is ready'})).toBeVisible();
  await expect(page.locator('.adapted-note')).toContainText(pathTitle);
  await main.getByRole('button',{name:`Add “${titles[2]}”`}).click();
  await main.getByRole('button',{name:`Move “${titles[2]}” up`}).click();await expect(main.getByText(`Moved “${titles[2]}” to position 2 of 3.`)).toBeAttached();
  await main.getByLabel(`Step number for “${titles[0]}”`).selectOption({label:'2'});
  await expect(page.locator('.path-order li strong')).toHaveText([titles[2],titles[0],titles[1]]);
  await main.getByLabel('Path name').fill(`Mia’s wonders ${tag}`);await main.getByRole('button',{name:'Save new version'}).click();
  await expect(page.getByRole('status').filter({hasText:'Saved as a new version.'})).toBeVisible();await expect(page.locator('.version-list li')).toHaveCount(2);
  await main.getByRole('button',{name:'Share with the community'}).click();await expect(main.getByRole('status').filter({hasText:'Shared with the community.'})).toBeVisible();
  await axe(page);await fits(page);await page.screenshot({path:`artifacts/spec-16/my-path-${info.project.name}.png`,fullPage:true});
  const myPathUrl=page.url();await page.goto('/paths?from=parents');
  const card=main.locator('.path-card').filter({hasText:`Mia’s wonders ${tag}`});await expect(card).toContainText('Shared by a parent');await expect(card).toHaveClass(/is-community/);await axe(page);
  await page.goto(myPathUrl);
  await main.getByRole('button',{name:'Add to Mia’s plan'}).click();await expect(main.getByText('Added to Mia’s plan.')).toBeVisible();

  const lesson=fixtures.lessons[1];await page.goto(lessonPath(lesson.title,lesson.lessonId));
  await main.getByRole('button',{name:'Add to Mia’s plan'}).click();await expect(main.getByText('Added to Mia’s plan.')).toBeVisible();
  await expect(page.getByRole('link',{name:'In Mia’s plan'})).toBeVisible();

  await page.goto('/plan');await expect(page).toHaveURL(/\/plan\/[0-9a-f-]{36}$/);
  const entries=page.locator('.plan-entry h3');await expect(entries).toHaveText([`Mia’s wonders ${tag}`,lesson.title]);
  await expect(page.locator('.plan-steps li').first()).toContainText(titles[2]);
  await main.getByRole('button',{name:`Move “${lesson.title}” up`}).click();await expect(entries).toHaveText([lesson.title,`Mia’s wonders ${tag}`]);
  await main.getByRole('button',{name:`Remove “${lesson.title}”`}).click();await expect(main.getByText(`Removed “${lesson.title}” from Mia’s plan.`)).toBeVisible();await expect(entries).toHaveCount(1);
  await main.getByRole('button',{name:'Undo'}).click();await expect(main.getByText(`“${lesson.title}” is back in the plan.`)).toBeVisible();await expect(entries).toHaveText([lesson.title,`Mia’s wonders ${tag}`]);
  await axe(page);await fits(page);await mkdir('artifacts/spec-17',{recursive:true});await page.screenshot({path:`artifacts/spec-17/plan-${info.project.name}.png`,fullPage:true});

  // Spec 18: progress per assignment, with undo; the same lesson inside the path stays separate.
  const lessonEntry=page.locator('.plan-entry').first();
  await lessonEntry.getByRole('button',{name:`Mark done “${lesson.title}”`}).click();await expect(main.getByText(`Marked “${lesson.title}” as done.`)).toBeVisible();
  await main.getByRole('button',{name:'Undo'}).click();await expect(main.getByText(`“${lesson.title}” is no longer marked done.`)).toBeVisible();
  await lessonEntry.getByRole('button',{name:`Mark done “${lesson.title}”`}).click();await expect(lessonEntry.locator('.done-label')).toContainText('Done');
  await expect(page.locator('.plan-entry').nth(1).getByRole('button',{name:`Mark done “${lesson.title}”`})).toBeVisible();
  // Spec 19: a newer version is offered, compared and chosen; past completion stays.
  await fixtures.publishNewVersion(lesson.revisionId,{title:`${lesson.title} (new)`});await page.reload();
  await lessonEntry.getByRole('button',{name:/Update available for/}).click();
  const panel=main.getByRole('region',{name:`What changes in ${lesson.title} (new)`});await expect(panel).toContainText('Name');await expect(panel).toContainText('Past completions stay in the history.');
  await axe(page);await page.screenshot({path:`artifacts/spec-17/update-${info.project.name}.png`,fullPage:true});
  await panel.getByRole('button',{name:'Use the new version'}).click();await expect(main.getByText(/now uses the newer version/)).toBeVisible();
  await expect(lessonEntry.locator('.done-label')).toContainText('Done with an earlier version');await expect(lessonEntry.locator('h3')).toHaveText(`${lesson.title} (new)`);
  // Spec 18: Continue learning on the home page offers the next lesson in plan order.
  await page.goto('/');await expect(page.getByRole('heading',{name:'Continue learning',level:1})).toBeVisible();
  const next=main.getByRole('article',{name:'Up next for Mia'});await expect(next).toContainText(titles[2]);await axe(page);await fits(page);
  await mkdir('artifacts/spec-18',{recursive:true});await page.screenshot({path:`artifacts/spec-18/home-${info.project.name}.png`,fullPage:true});
  await next.getByRole('button',{name:`Mark done “${titles[2]}”`}).click();await expect(next.getByText(`Marked “${titles[2]}” as done.`)).toBeVisible();
  await expect(next.locator('h3')).toHaveText(titles[0]);
  await page.goto('/plan');

  const exported=await(await page.request.get('/api/account/export')).json();
  expect(exported.children).toHaveLength(1);expect(exported.children[0].plans[0].entries).toHaveLength(2);expect(exported.children[0].plans[0].entries.flatMap((entry:{assignments:{completions:unknown[]}[]})=>entry.assignments).filter((item:{completions:unknown[]})=>item.completions.length)).toHaveLength(2);expect(exported.paths.some((path:{adapted_from_title:string})=>path.adapted_from_title===pathTitle)).toBe(true);
  await page.goto('/my-paths');await expect(page.getByRole('link',{name:`Mia’s wonders ${tag}`,exact:true})).toBeVisible();await axe(page);await fits(page);

  await page.goto('/plan/children');await axe(page);await fits(page);await main.getByRole('button',{name:'Delete Mia'}).click();
  await expect(main.getByText('Mia and their plans were deleted.')).toBeVisible();await page.goto('/plan');await expect(page.getByRole('heading',{name:'Add your first child'})).toBeVisible();
});
