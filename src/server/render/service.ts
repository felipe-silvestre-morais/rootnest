import {createHash,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {readSiteAddress} from '@/config/site';
import {withContentActor} from '../db/content-context';
import {consumeLimit} from '../auth/rate-limit';
import {getAuthorisedAsset} from '../media/service';
import type {ObjectStore} from '../media/store';
import {counter,histogram,log,slowSecondsBuckets,upDownCounter} from '../observability';
import {PremiumError,premiumMessages} from '../access/premium';
import {RENDER_VERSION,renderLessonPdf,renderGuidePdf,renderSheetImage,printChecks,type SourcePage} from './a4';

export type RenderKind='pdf'|'guide'|'page-1'|'page-2'|'preview-1'|'preview-2'|'card-1';
type Page={number:number;key:string;width:number;height:number;sha256:string};
type Revision={id:string;published:boolean;premium:boolean;open:boolean;title:string;ageMin:number;ageMax:number;objectives:string[];prerequisites:string[];parentGuidance:string;answers:string[];pages:Page[]};

const renderTime=histogram('entrello.render.duration','s',slowSecondsBuckets,'Lesson renders by kind and whether a stored copy was reused.');
const inflight=upDownCounter('entrello.render.inflight','{render}','Renders running or waiting for a render slot in this process.');
const renderLimited=counter('entrello.render.limited','{render}','Draft renders refused by the hourly limit.');
const family=(kind:RenderKind)=>kind.startsWith('page')?'page':kind.startsWith('preview')?'preview':kind.startsWith('card')?'card':kind;

// Two renders per process keep memory bounded; others wait their turn.
let active=0;const waiting:(()=>void)[]=[];
async function limited<T>(run:()=>Promise<T>){
  inflight.add(1);
  try{
    if(active>=2)await new Promise<void>(resolve=>waiting.push(resolve));
    active++;
    try{return await run();}finally{active--;waiting.shift()?.();}
  }finally{inflight.add(-1);}
}

async function loadRevision(pool:Pool,actor:string|null,id:string):Promise<Revision>{
  return withContentActor(pool,actor,async client=>{
    // RLS limits this to owners, editors and approved public revisions.
    const row=(await client.query(`SELECT r.id,r.title,r.age_min,r.age_max,r.objectives,r.prerequisites,r.parent_guidance,r.answers,r.status='approved' AND r.visibility='public' AS published,l.premium,lesson_open(r.id) AS open
      FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1`,[id])).rows[0];
    if(!row) throw new ContentError('This lesson is not available.',404);
    const pages=(await client.query(`SELECT p.page_number,m.original_key,m.width,m.height,m.sha256 FROM lesson_page p JOIN media_asset m ON m.id=p.asset_id AND m.state='ready'
      WHERE p.revision_id=$1 ORDER BY p.page_number`,[id])).rows;
    if(!pages.length) throw new ContentError('Add complete page images and save the lesson before downloading it.',409);
    return {id:row.id,published:row.published as boolean,premium:row.premium as boolean,open:row.open as boolean,title:row.title,ageMin:row.age_min,ageMax:row.age_max,objectives:row.objectives,prerequisites:row.prerequisites,parentGuidance:row.parent_guidance,answers:row.answers,
      pages:pages.map(page=>({number:page.page_number,key:page.original_key,width:page.width,height:page.height,sha256:page.sha256}))};
  });
}
function guideOf(revision:Revision){const {title,ageMin,ageMax,objectives,prerequisites,parentGuidance,answers}=revision;return {title,ageMin,ageMax,objectives,prerequisites,parentGuidance,answers};}
export function renderFilename(title:string,kind:RenderKind){
  const slug=title.normalize('NFKD').replace(/[^\w\s-]/g,'').trim().toLowerCase().replace(/[\s_-]+/g,'-').slice(0,60).replace(/-$/,'')||'lesson';
  return kind==='pdf'?`${slug}-entrello.pdf`:kind==='guide'?`${slug}-parent-guide-entrello.pdf`:`${slug}-${kind}-entrello.${kind.startsWith('page')?'png':'webp'}`;
}

// Premium lessons: everyone may see the card and the on-screen preview of page 1; full-size pages, the PDF and
// the guide need Premium (a full-size page 1 would print as well as the download).
const teaser=(kind:RenderKind)=>kind==='card-1'||kind==='preview-1';
// Without Premium, page 1 of a premium lesson is the protected copy: readable top third, blurred rest, 72 DPI.
// It is stored as its own kind so it and the clear preview never stand in for each other.
type StoredKind=RenderKind|'locked-1';
// Sheet images: a published free lesson's file is kept for a few minutes, then checked again cheaply by its
// fingerprint; a draft is checked every time. A premium lesson's file is never kept, so no cache hands it on.
export function previewCache(render:{fingerprint:string;published:boolean;premium:boolean}){
  return {'Cache-Control':render.premium?'private, no-store':render.published?'private, max-age=300':'private, no-cache',ETag:`"${render.fingerprint}"`};
}
// Serve the stored render when its fingerprint still matches; otherwise render, store and record it.
export async function renderLesson(pool:Pool,store:ObjectStore,actor:string|null,id:string,kind:RenderKind,limitKey:string){
  const render=await renderLessonFile(pool,store,actor,id,kind,limitKey,null);return {...render,bytes:render.bytes!};
}
// The fingerprint names the exact file, so a browser that already has it (If-None-Match) gets no bytes back.
export async function renderLessonFile(pool:Pool,store:ObjectStore,actor:string|null,id:string,kind:RenderKind,limitKey:string,cached:string|null){
  const started=performance.now();let cache='miss';
  try{const result=await renderLessonFileInner(pool,store,actor,id,kind,limitKey,cached,value=>{cache=value;});
    renderTime.record((performance.now()-started)/1000,{kind:family(kind),cache,outcome:'ok'});return result;}
  catch(error){renderTime.record((performance.now()-started)/1000,{kind:family(kind),cache,outcome:'error'});throw error;}
}
async function renderLessonFileInner(pool:Pool,store:ObjectStore,actor:string|null,id:string,kind:RenderKind,limitKey:string,cached:string|null,note:(cache:'browser'|'stored'|'miss')=>void){
  const revision=await loadRevision(pool,actor,id),site=readSiteAddress();
  if(!revision.open&&!teaser(kind))throw new PremiumError(premiumMessages.lesson);
  const locked=kind==='preview-1'&&!revision.open,storedKind:StoredKind=locked?'locked-1':kind;
  const pageNumber=kind.includes('-')?Number(kind.split('-')[1]):0;
  if(pageNumber&&!revision.pages.some(page=>page.number===pageNumber)) throw new ContentError('This page is not part of the lesson.',404);
  const source=pageNumber?revision.pages.filter(page=>page.number===pageNumber):revision.pages;
  const fingerprint=createHash('sha256').update(JSON.stringify([RENDER_VERSION,storedKind,site,revision.pages.length,source.map(page=>[page.number,page.sha256,page.width,page.height]),kind==='guide'?guideOf(revision):kind==='pdf'?revision.title:''])).digest('hex');
  const mimeType=kind==='pdf'||kind==='guide'?'application/pdf':kind.startsWith('page')?'image/png':'image/webp';
  const result={mimeType,filename:renderFilename(revision.title,kind),fingerprint,published:revision.published,premium:revision.premium};
  if(cached===fingerprint){note('browser');return {...result,bytes:null};}
  const stored=(await withContentActor(pool,actor,client=>client.query('SELECT object_key FROM lesson_render WHERE revision_id=$1 AND kind=$2 AND fingerprint=$3',[id,storedKind,fingerprint]))).rows[0];
  if(stored){try{const bytes=await store.get(stored.object_key);note('stored');return {...result,bytes};}catch{/* A missing object is rendered again below. */}}
  // Published revisions are a fixed, cached set, so the catalogue never hits this limit; it bounds
  // re-renders of drafts and private revisions, whose content can keep changing.
  if(!revision.published){
    const limit=await consumeLimit(pool,`lesson-render:${limitKey}`,60,3600);
    if(!limit.allowed){renderLimited.add(1);throw new ContentError('Too many new downloads were prepared. Please try again later.',429);}
  }
  const bytes=await limited(async()=>{
    if(kind==='guide')return renderGuidePdf(guideOf(revision),site);
    const pages:SourcePage[]=await Promise.all(source.map(async page=>({image:await store.get(page.key),width:page.width,height:page.height})));
    if(kind==='pdf')return renderLessonPdf(pages,{title:revision.title},site);
    // Cards show a page about 300 pixels wide, so their copy is smaller than the preview and still sharp on dense screens.
    return renderSheetImage(pages[0],site,{dpi:kind.startsWith('page')?200:kind.startsWith('card')?64:locked?72:96,format:kind.startsWith('page')?'png':'webp',index:pageNumber-1,count:revision.pages.length,locked});
  });
  const key=`renders/${id}/${randomUUID()}.${mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'webp'}`;
  try{
    await withContentActor(pool,actor,client=>client.query('SELECT reserve_render_object($1,$2)',[id,key]));
    await store.put(key,bytes,mimeType);
    await withContentActor(pool,actor,client=>client.query('SELECT record_lesson_render($1,$2,$3,$4,$5,$6)',[id,storedKind,fingerprint,key,mimeType,bytes.length]));
  }catch(error){log.warn('render.store_failed',{kind:family(kind),...(typeof error==='object'&&error&&'code' in error?{pg_code:String((error as {code:unknown}).code)}:{})});}
  return {...result,bytes};
}

// Admins only: a saved page exactly as it is stored, with no Entrello footer, for reuse outside a printed sheet.
export async function lessonOriginal(pool:Pool,store:ObjectStore,actor:string|null,id:string,page:number){
  const found=await withContentActor(pool,actor,async client=>{
    if(!(await client.query('SELECT app_is_admin() AS allowed')).rows[0].allowed)throw new ContentError('Administrator access is required.',403);
    return (await client.query(`SELECT r.title,m.original_key FROM lesson_revision r JOIN lesson_page p ON p.revision_id=r.id JOIN media_asset m ON m.id=p.asset_id AND m.state='ready'
      WHERE r.id=$1 AND p.page_number=$2`,[id,page])).rows[0] as {title:string;original_key:string}|undefined;
  });
  if(!found)throw new ContentError('This page is not part of the lesson.',404);
  const slug=renderFilename(found.title,'pdf').replace(/-entrello\.pdf$/,'');
  return {bytes:await store.get(found.original_key),mimeType:'image/webp',filename:`${slug}-page-${page}-original.webp`};
}

// Lesson Studio previews unsaved page choices; only people who may open the original file can render it.
async function assetPage(pool:Pool,store:ObjectStore,actor:string,assetId:string):Promise<SourcePage>{
  const asset=await getAuthorisedAsset(pool,actor,assetId,'original');
  const meta=await withContentActor(pool,actor,client=>client.query("SELECT width,height FROM media_asset WHERE id=$1 AND state='ready'",[assetId]));
  return {image:await store.get(asset.key),width:meta.rows[0].width,height:meta.rows[0].height};
}
export async function renderAssetPreview(pool:Pool,store:ObjectStore,actor:string,assetId:string,index:number,count:number){
  const limit=await consumeLimit(pool,`studio-preview:${actor}`,300,3600);
  if(!limit.allowed) throw new ContentError('Too many previews were prepared. Please try again later.',429);
  return limited(async()=>renderSheetImage(await assetPage(pool,store,actor,assetId),readSiteAddress(),{dpi:96,format:'webp',index,count}));
}
export async function assetPrintChecks(pool:Pool,store:ObjectStore,actor:string,assetIds:string[]){
  if(assetIds.length<1||assetIds.length>2) throw new ContentError('Choose one or two pages to check.');
  const limit=await consumeLimit(pool,`studio-preview:${actor}`,300,3600);
  if(!limit.allowed) throw new ContentError('Too many previews were prepared. Please try again later.',429);
  return limited(async()=>printChecks(await Promise.all(assetIds.map(id=>assetPage(pool,store,actor,id)))));
}
