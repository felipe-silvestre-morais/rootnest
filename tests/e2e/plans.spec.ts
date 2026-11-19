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

const dayOffset=(days:number)=>{const date=new Date();date.setDate(date.getDate()+days);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;};
const dayLabel=(days:number)=>{const date=new Date();date.setDate(date.getDate()+days);return date.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});};

test('a parent makes a path and plans lessons on a calendar with undo',async({page,request,isMobile},info)=>{
  test.setTimeout(150000);const main=page.locator('#main-content');page.on('dialog',dialog=>void dialog.accept());
  await page.goto('/plan');await expect(page.getByRole('heading',{name:'Sign in to make a plan'})).toBeVisible();
  await signUp(page,request);
  await page.goto('/plan');await expect(main.getByRole('heading',{name:'My Plan',level:1})).toBeVisible();await expect(main.getByText('Your calendar is ready.')).toBeVisible();
  await expect(main.getByRole('heading',{name:/This week/})).toBeVisible();await expect(main.getByText(/nickname|child profile/i)).toHaveCount(0);await axe(page);await fits(page);
  await page.goto('/plan/children');await expect(page).toHaveURL(/\/plan$/);

  // Paths are built from the library, so save the extra lesson first.
  const extra=fixtures.lessons[2];await page.goto(lessonPath(extra.title,extra.lessonId));await main.getByRole('button',{name:'Save lesson'}).click();await expect(main.getByRole('button',{name:'Saved to My Library'})).toBeVisible();
  await page.goto('/my-paths/new');await expect(main.getByRole('radio',{name:/Science/})).toBeChecked();
  await expect(main.getByRole('region',{name:'Your saved Science lessons'})).toContainText(titles[2]);await axe(page);await fits(page);
  await mkdir('artifacts/spec-16',{recursive:true});await page.screenshot({path:`artifacts/spec-16/new-path-${info.project.name}.png`,fullPage:true});
  await page.goto(pathHref(pathTitle,curated.pathId));await expect(main.getByRole('button',{name:'Adapt this path'})).toHaveCount(0);
  // Parents can't copy a path: the old adapt request is refused, so the parent makes their own with the same two lessons.
  const refused=await page.request.post('/api/my-paths',{headers:{origin:'http://127.0.0.1:3000'},data:{fromRevisionId:curated.revisionId}});expect(refused.status()).toBe(400);
  // A parent's path is built from their library, so save the two lessons first.
  for(const lesson of fixtures.lessons.slice(0,2))expect((await page.request.post('/api/library',{headers:{origin:'http://127.0.0.1:3000'},data:{kind:'lesson',id:lesson.revisionId}})).ok()).toBe(true);
  const adapted=await(await page.request.post('/api/my-paths',{headers:{origin:'http://127.0.0.1:3000'},data:{document:{title:pathTitle,description:'',subjectId:'science',ageMin:4,ageMax:9,goal:'',prerequisites:[],tags:['nature'],revisionIds:fixtures.lessons.slice(0,2).map(lesson=>lesson.revisionId)}}})).json();await page.goto(`/my-paths/${adapted.pathId}?notice=created`);await expect(page.getByRole('status').filter({hasText:'Your path is saved.'})).toBeVisible();
  await expect(page.locator('.adapted-note')).toHaveCount(0);
  await main.getByRole('button',{name:`Add “${titles[2]}”`}).click();
  await main.getByRole('button',{name:`Move “${titles[2]}” up`}).click();await expect(main.getByText(`Moved “${titles[2]}” to position 2 of 3.`)).toBeAttached();
  await main.getByLabel(`Step number for “${titles[0]}”`).selectOption({label:'2'});
  await expect(page.locator('.path-order li strong')).toHaveText([titles[2],titles[0],titles[1]]);
  const myTitle=`Our wonders ${tag}`;await main.getByLabel('Path name').fill(myTitle);await main.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('status').filter({hasText:'Changes saved.'})).toBeVisible();await expect(page.locator('.version-list li')).toHaveCount(0);
  await main.getByRole('button',{name:'Share with the community'}).click();await expect(main.getByRole('status').filter({hasText:'Shared with the community.'})).toBeVisible();
  await axe(page);await fits(page);await page.screenshot({path:`artifacts/spec-16/my-path-${info.project.name}.png`,fullPage:true});
  const myPathUrl=page.url();await page.goto('/paths?from=parents');
  const card=main.locator('.path-card').filter({hasText:myTitle});await expect(card).toContainText('Shared by a parent');await expect(card).toHaveClass(/is-community/);await axe(page);

  // Added from the lesson page: in My Plan, waiting for a day.
  const lesson=fixtures.lessons[1];await page.goto(lessonPath(lesson.title,lesson.lessonId));
  await main.getByRole('button',{name:'Add to My Plan'}).click();await expect(main.getByText('Added to My Plan.')).toBeVisible();
  await expect(page.getByRole('link',{name:'In My Plan'})).toBeVisible();

  await page.goto('/plan');const waiting=main.locator('.plan-shelf');await expect(waiting).toContainText(lesson.title);await expect(main.locator('.up-next')).toContainText(lesson.title);await expect(main.locator('.up-next')).toContainText('Not on the calendar yet');
  // Pick a day, with a clock time, without dragging.
  await waiting.getByRole('button',{name:`Pick a day for “${lesson.title}”`}).click();let dialog=page.getByRole('dialog');await dialog.getByLabel('Day').fill(dayOffset(1));await dialog.getByLabel('Time').fill('09:30');await dialog.getByRole('button',{name:'Add to calendar'}).click();
  await expect(main.getByText(`“${lesson.title}” is tomorrow at 09:30.`)).toBeVisible();await expect(main.locator('.up-next')).toContainText('Tomorrow at 09:30');
  // Undo puts it back; a saved lesson is dragged from the shelf onto today.
  await main.getByRole('button',{name:'Undo'}).click();await expect(main.locator('.up-next')).toContainText('Not on the calendar yet');
  await waiting.getByRole('button',{name:`Pick a day for “${lesson.title}”`}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Day').fill(dayOffset(1));await dialog.getByLabel('Time').fill('09:30');await dialog.getByRole('button',{name:'Add to calendar'}).click();await expect(main.getByText(`“${lesson.title}” is tomorrow at 09:30.`)).toBeVisible();
  const shelf=main.locator('.plan-shelf'),today=main.getByRole('region',{name:dayLabel(0),exact:true});
  await expect(shelf.getByRole('listitem').filter({hasText:titles[2]})).toBeVisible();
  // Phones have no drag, so they use the same button a keyboard would.
  if(isMobile){await shelf.getByRole('button',{name:`Pick a day for “${titles[2]}”`}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Day').fill(dayOffset(0));await dialog.getByRole('button',{name:'Add to calendar'}).click();}
  else await shelf.getByRole('listitem').filter({hasText:titles[2]}).dragTo(today);
  await expect(today.locator('.calendar-card')).toContainText(titles[2]);await expect(shelf.getByRole('listitem').filter({hasText:titles[2]})).toHaveCount(0);await expect(today.locator('.calendar-card')).toContainText('16:00');

  // A made path fills the chosen weekdays, in order.
  await shelf.getByRole('button',{name:'Made by you (1)'}).click();
  await expect(shelf.getByRole('button',{name:`Pick days for “${myTitle}”`})).toBeVisible();
  await shelf.getByRole('button',{name:`Pick days for “${myTitle}”`}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Start date').fill(dayOffset(14));await dialog.getByLabel('Time').fill('10:15');
  await expect(dialog).toContainText('3 lessons');await dialog.getByRole('button',{name:'Add to calendar'}).click();await expect(main.getByText(`“${myTitle}” is on the calendar.`)).toBeVisible();await shelf.getByRole('button',{name:/^In My Plan/}).click();await expect(waiting).toContainText('0 of 3 done, 3 on the calendar');
  await expect(page.locator('.skip-link')).not.toBeFocused();
  await axe(page);await fits(page);await mkdir('artifacts/plan',{recursive:true});await page.screenshot({path:`artifacts/plan/week-${info.project.name}.png`,fullPage:true});
  await main.getByRole('button',{name:'Month',exact:true}).click();await expect(main.getByRole('heading',{name:/Month/})).toBeVisible();await axe(page);await fits(page);await page.screenshot({path:`artifacts/plan/month-${info.project.name}.png`,fullPage:true});await main.getByRole('button',{name:'Week',exact:true}).click();

  // Spec 18: progress per assignment, with undo, from the item panel.
  const item=main.getByRole('button',{name:new RegExp(`^${titles[2]},`)});await item.click();dialog=page.getByRole('dialog');await expect(dialog.getByRole('link',{name:'Start'})).toBeVisible();await axe(page);
  await dialog.getByRole('button',{name:'Mark done'}).click();await expect(dialog.locator('.done-label')).toContainText('Done');await dialog.getByRole('button',{name:'Close'}).click();
  await expect(main.getByText(`Marked “${titles[2]}” as done.`)).toBeVisible();await expect(today.locator('.calendar-card')).toHaveClass(/is-done/);
  await main.getByRole('button',{name:'Undo'}).click();await expect(main.getByText(`“${titles[2]}” is no longer marked done.`)).toBeVisible();await expect(today.locator('.calendar-card')).not.toHaveClass(/is-done/);
  // Moving from the panel, and leaving the calendar without leaving the plan.
  await item.click();dialog=page.getByRole('dialog');await dialog.getByLabel('Day').fill(dayOffset(1));await dialog.getByLabel('Time').fill('11:00');await dialog.getByRole('button',{name:'Move to this day'}).click();await expect(main.getByRole('region',{name:dayLabel(0),exact:true}).locator('.calendar-card')).toHaveCount(0);
  await main.getByRole('button',{name:'Undo'}).click();await expect(today.locator('.calendar-card')).toContainText(titles[2]);
  await page.reload();await expect(today.locator('.calendar-card')).toContainText('16:00');
  await item.click();dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'Remove from calendar'}).click();await expect(waiting).toContainText(titles[2]);
  await waiting.getByRole('button',{name:`Remove “${titles[2]}”`}).click();await page.getByRole('dialog').getByRole('button',{name:'Remove',exact:true}).click();await expect(main.getByText(`Removed “${titles[2]}” from My Plan.`)).toBeVisible();await main.getByRole('button',{name:'Undo'}).click();await expect(main.getByText(`“${titles[2]}” is back in My Plan.`)).toBeVisible();

  // A lesson has one version: an admin's change shows straight away, with no update to choose, and past completion stays.
  const dated=main.getByRole('button',{name:new RegExp(`^${lesson.title},`)});await expect(dated).toBeVisible();
  await dated.first().click();dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'Mark done'}).click();await expect(dialog.locator('.done-label')).toContainText('Done');await dialog.getByRole('button',{name:'Close'}).click();
  await fixtures.changeLive(lesson.revisionId,{title:`${lesson.title} (new)`});await page.reload();
  const renamed=main.getByRole('button',{name:new RegExp(`^${lesson.title} \\(new\\),`)});await renamed.first().click();dialog=page.getByRole('dialog');
  await expect(dialog.locator('.done-label')).toContainText('Done');await expect(dialog.getByRole('button',{name:/Update available/})).toHaveCount(0);
  await axe(page);await page.screenshot({path:`artifacts/plan/changed-lesson-${info.project.name}.png`,fullPage:true});await dialog.getByRole('button',{name:'Close'}).click();
  // Spec 18: Continue learning on the home page offers what is next on the calendar.
  await page.goto('/');await expect(page.getByRole('heading',{name:'Continue learning',level:1})).toBeVisible();
  const next=main.getByRole('article',{name:'Up next'});await expect(next).toContainText(titles[2]);await axe(page);await fits(page);
  await mkdir('artifacts/spec-18',{recursive:true});await page.screenshot({path:`artifacts/spec-18/home-${info.project.name}.png`,fullPage:true});

  const exported=await(await page.request.get('/api/account/export')).json();
  expect(exported.children).toBeUndefined();expect(exported.plan.entries).toHaveLength(3);expect(exported.plan.entries.flatMap((entry:{assignments:{scheduledFor:string|null}[]})=>entry.assignments).filter((row:{scheduledFor:string|null})=>row.scheduledFor)).toHaveLength(4);expect(exported.paths.some((path:{adapted_from_title:string})=>path.adapted_from_title===pathTitle)).toBe(true);
  await page.goto('/my-paths');await expect(page.getByRole('link',{name:myTitle,exact:true})).toBeVisible();await axe(page);await fits(page);

  // A saved lesson goes to My Plan straight from its library card.
  const saved=fixtures.lessons[0];await page.goto(lessonPath(saved.title,saved.lessonId));await main.getByRole('button',{name:'Save lesson'}).click();await expect(main.getByRole('button',{name:'Saved to My Library'})).toBeVisible();
  await page.goto('/library');const added=main.getByRole('button',{name:`Add ${saved.title} to My Plan`});await expect(main.getByRole('button',{name:`Remove ${saved.title} from library`})).toBeVisible();await added.click();await expect(main.getByText(`Added “${saved.title}” to My Plan.`)).toBeVisible();
  await page.reload();await expect(added).toHaveCount(0);await expect(main.locator('.library-shelf-item').filter({hasText:saved.title}).getByRole('link',{name:'In My Plan'})).toBeVisible();await axe(page);await fits(page);
  await page.goto('/plan');await expect(main.locator('.plan-shelf')).toContainText(saved.title);
});
