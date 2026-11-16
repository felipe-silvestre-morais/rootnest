import {randomUUID} from 'node:crypto';
import {expect,test,type APIRequestContext,type Browser,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createPool} from '../../src/server/db/connection';

// Occasion themes: an administrator turns Christmas on and off; visitors see decorations that take no room on the page,
// can hide them, and never see them in print, with reduced motion still or in the admin area.
const emails:string[]=[];
const ownerPool=async()=>{const env={...parseEnv(await readFile('.env.local','utf8')),...process.env};return createPool({...env,DATABASE_URL:env.MIGRATION_DATABASE_URL});};
const axe=async(page:Page)=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
const decor=(page:Page)=>page.locator('.occasion-decor');
const boxes=(page:Page)=>page.evaluate(()=>[...document.querySelectorAll('.header-inner > *, .footer-inner > *:not(.occasion-toggle), .explore-banner > *, .lesson-card')].map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height).map(r=>{return [Math.round(r.x+scrollX),Math.round(r.y+scrollY),Math.round(r.width),Math.round(r.height)];}));
async function signUp(page:Page,request:APIRequestContext){
  const email=`occasions-${randomUUID()}@example.test`,password='A parent occasions password 123!';emails.push(email);
  await request.post('/api/auth/sign-up/email',{headers:{origin:'http://127.0.0.1:3000'},data:{name:'Theme Admin',email,password,parentConfirmed:true,callbackURL:'http://127.0.0.1:3000/sign-in?verified=1'}});
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{try{const inbox=await(await request.get('http://127.0.0.1:8025/api/v1/messages')).json();message=inbox.messages.find((m:{To:{Address:string}[]})=>m.To.some(to=>to.Address===email));return !!message;}catch{return false;}}).toBe(true);
  const mail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();await page.goto(mail.Text.match(/https?:\/\/\S+/)[0]);
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/account/);
  return email;
}
test.afterAll(async()=>{const owner=await ownerPool();try{
  await owner.query('DELETE FROM auth_user WHERE email=ANY($1)',[emails]);
}finally{await owner.end();}});

test('a Christmas preview decorates the page without moving it, and visitors can hide it',async({page},info)=>{
  await page.goto('/explore?occasion=christmas');
  await expect(page.locator('html')).toHaveAttribute('data-occasion','christmas');
  await expect(page.locator('.site-header .occasion-garland')).toBeVisible();
  await expect(page.locator('.site-header .occasion-logo')).toBeVisible();
  await expect(page.locator('.explore-banner .occasion-banner .xmas-holly')).toBeVisible();
  await expect(page.locator('.site-footer .occasion-footer')).toBeAttached();
  await expect(page.locator('.site-header .occasion-hangers .xmas-hanger')).toHaveCount(6);
  // Small touches drawn by CSS: snow on every card, and (on wide screens) a bauble under each menu link and a bow on the account button.
  expect(await page.locator('.lesson-card, .path-card').first().evaluate(el=>getComputedStyle(el,'::after').backgroundImage)).toContain('data:image/svg+xml');
  if(info.project.name==='desktop'){
    expect(await page.locator('.main-nav .nav-link').first().evaluate(el=>getComputedStyle(el,'::before').backgroundImage)).toContain('data:image/svg+xml');
    expect(await page.locator('.header-account .button').last().evaluate(el=>getComputedStyle(el,'::after').backgroundImage)).toContain('data:image/svg+xml');
  }
  for(const piece of await decor(page).all())await expect(piece).toHaveAttribute('aria-hidden','true');
  expect(await decor(page).evaluateAll(pieces=>pieces.every(piece=>getComputedStyle(piece).position==='absolute'&&getComputedStyle(piece).pointerEvents==='none'))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // The page's own colours are untouched.
  expect(await page.locator('.button-primary').first().evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(64, 87, 214)');
  await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await expect(decor(page).first()).toBeVisible();await axe(page);
  // With reduced motion nothing in the decorations runs.
  expect(await page.evaluate(()=>document.getAnimations().filter(a=>(a.effect as KeyframeEffect|null)?.target instanceof Element&&((a.effect as KeyframeEffect).target as Element).closest('.occasion-decor')).length)).toBe(0);
  await page.emulateMedia({media:'print'});await expect(decor(page).first()).toBeHidden();await page.emulateMedia({media:'screen'});
  // Hiding is remembered by this browser, and showing them again works.
  const themed=await boxes(page);
  await page.getByRole('button',{name:'Hide the Christmas decorations'}).click();
  await expect(decor(page)).toHaveCount(0);
  // The decorations and the switch take no room: every part of the header, banner and footer stays where it was.
  expect(await boxes(page)).toEqual(themed);await expect(page.locator('html')).not.toHaveAttribute('data-occasion',/.+/);
  await page.reload();await expect(page.getByRole('button',{name:'Show the Christmas decorations'})).toBeVisible();await expect(decor(page)).toHaveCount(0);
  await page.getByRole('button',{name:'Show the Christmas decorations'}).click();await expect(decor(page).first()).toBeVisible();
  // ?occasion=none ends the preview in this tab.
  await page.goto('/explore?occasion=none');await expect(decor(page)).toHaveCount(0);await expect(page.locator('.occasion-toggle')).toHaveCount(0);
});

test('an administrator turns Christmas on for everyone and off again',async({page,request,browser},info)=>{
  // One site-wide setting: run this once, not on every device at the same time.
  test.skip(info.project.name!=='desktop','The site theme is shared, so one device runs this.');
  test.setTimeout(120000);await page.emulateMedia({reducedMotion:'reduce'});
  // Whatever happens, the site ends with no theme.
  const reset=async()=>{const owner=await ownerPool();try{await owner.query("UPDATE site_occasion SET occasion='none',updated_by=NULL");}finally{await owner.end();}};
  try{await adminJourney(page,request,browser);}finally{await reset();}
});
async function adminJourney(page:Page,request:APIRequestContext,browser:Browser){
  const email=await signUp(page,request);
  const owner=await ownerPool();try{await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email]);}finally{await owner.end();}
  await page.goto('/admin');await page.getByRole('link',{name:/Site theme/}).click();await expect(page).toHaveURL(/\/admin\/occasions/);
  const main=page.locator('#main-content');
  await expect(main.getByText('Now showing:')).toContainText('No theme');
  await main.getByRole('radio',{name:/^Christmas/}).check();await main.getByRole('button',{name:'Show Christmas'}).click();
  await expect(main.getByRole('status')).toHaveText('Christmas is on. Families see it within about a minute.');
  // The admin area itself stays plain.
  await expect(decor(page)).toHaveCount(0);await axe(page);
  await page.goto('/admin');await expect(page.getByRole('link',{name:/Site theme/})).toContainText('Christmas on');
  // A new visitor sees the decorations.
  const visitor=await browser.newContext({reducedMotion:'reduce'}),visit=await visitor.newPage();
  await visit.goto('/explore');await expect(visit.locator('.site-header .occasion-garland')).toBeVisible();
  await visitor.close();
  await page.goto('/admin/occasions');await main.getByRole('radio',{name:/^No theme/}).check();await main.getByRole('button',{name:'Turn the theme off'}).click();
  await expect(main.getByRole('status')).toHaveText('The theme is off. Families see the usual Entrello within about a minute.');
  const later=await browser.newContext(),again=await later.newPage();await again.goto('/explore');await expect(again.locator('.site-header')).toBeVisible();
  await again.waitForLoadState('networkidle');await expect(decor(again)).toHaveCount(0);await later.close();
}
