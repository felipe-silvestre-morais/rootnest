import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';

// The blog: a moderator writes a post with formatting, a picture and a lesson card, previews it, publishes it,
// and families read it from the header; drafts stay hidden from everyone else.
const emails:string[]=[],posts:string[]=[];
const ownerPool=async()=>{const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};return createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL});};
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
async function signUpModerator(page:Page,request:APIRequestContext){
  const email=`blog-${randomUUID()}@example.test`,password='A blog moderator password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Blog Moderator',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  const owner=await ownerPool();try{await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email]);}finally{await owner.end();}
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
}
test.afterAll(async()=>{const owner=await ownerPool();try{
  await owner.query('DELETE FROM blog_post WHERE id=ANY($1::uuid[])',[posts]);
  await owner.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);
}finally{await owner.end();}});

test('the blog page welcomes visitors and is in the header and footer',async({page})=>{
  await page.goto('/blog');
  await expect(page).toHaveTitle('Blog | Rootnest');
  await expect(page.getByRole('heading',{level:1})).toHaveText('News from the nest');
  await axe(page);
  await page.getByRole('link',{name:'All posts'}).first().click();
  await expect(page).toHaveURL(/\/blog\/all$/);
  await expect(page.getByRole('navigation',{name:'Kinds of post'}).getByRole('link',{name:'All posts'})).toHaveAttribute('aria-current','page');
  await axe(page);
  await page.goto('/');
  await page.getByRole('navigation',{name:'Footer navigation'}).getByRole('link',{name:'Blog',exact:true}).click();
  await expect(page).toHaveURL(/\/blog$/);
});

test('a moderator writes, previews and publishes a post that families can read',async({page,request,browser})=>{
  test.setTimeout(120_000);
  await signUpModerator(page,request);
  await page.goto('/admin');await page.getByRole('link',{name:/Blog/}).first().click();
  await expect(page.getByRole('heading',{level:1,name:'Blog posts'})).toBeVisible();
  await page.getByRole('link',{name:'Write a post'}).first().click();
  const title=`Leaves are falling ${randomUUID().slice(0,6)}`;
  await page.getByPlaceholder('Give your post a title').fill(title);
  await page.getByLabel('Summary').fill('Three new autumn lessons to try this week.');
  await page.getByText('New lessons',{exact:true}).click();
  const text=page.getByLabel('Post text');
  await text.fill('We added new lessons.\n\nSee them on ');
  await page.getByRole('button',{name:'Bold'}).click();await page.keyboard.type('Explore');
  await expect(text).toHaveValue(/\*\*Explore\*\*/);
  await text.press('End');await text.pressSequentially('\n\n## Try this\n\n- Collect leaves\n- Make a rubbing');
  const png=await sharp({create:{width:900,height:600,channels:3,background:'#ffd1bd'}}).png().toBuffer();
  await page.locator('input[type=file]').first().setInputFiles({name:'cover.png',mimeType:'image/png',buffer:png});
  await expect(page.getByRole('img',{name:'The post’s cover picture'})).toBeVisible();
  const preview=page.getByRole('complementary',{name:'Preview'});
  if(!(await preview.isVisible()))await page.getByRole('button',{name:'Preview'}).click();
  await expect(preview.getByRole('heading',{name:'Try this'})).toBeVisible();
  await expect(preview.locator('strong',{hasText:'Explore'})).toBeVisible();
  if(await page.getByRole('button',{name:'Write'}).isVisible())await page.getByRole('button',{name:'Write'}).click();
  await page.getByRole('button',{name:'Save draft'}).click();
  await expect(page).toHaveURL(/\/admin\/blog\/[0-9a-f-]{36}\?saved=1/);
  const id=new URL(page.url()).pathname.split('/').at(-1)!;posts.push(id);
  await axe(page);

  // Not public yet.
  const visitor=await browser.newPage();
  const draft=await visitor.goto(`/blog/post-${id}`);expect(draft?.status()).toBe(404);

  await page.getByRole('button',{name:'Publish'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Publish'}).click();
  await expect(page.getByRole('status')).toContainText('Published');

  await visitor.goto('/blog');
  await visitor.getByRole('link',{name:title}).click();
  await expect(visitor.getByRole('heading',{level:1})).toHaveText(title);
  await expect(visitor.getByRole('heading',{name:'Try this'})).toBeVisible();
  await expect(visitor.locator('article img').first()).toBeVisible();
  await axe(visitor);
  await visitor.close();

  // Unpublishing takes it off the blog again.
  await page.getByRole('button',{name:'Unpublish'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Unpublish'}).click();
  await expect(page.getByRole('status')).toContainText('draft again');
});
