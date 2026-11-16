import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {PDFDocument} from 'pdf-lib';
import {createPool} from '@/server/db/connection';
import {emptyLesson} from '@/features/authoring/document';
import {createLesson,saveLesson,getLesson} from '@/server/authoring/service';
import {ingestImage,getAuthorisedAsset,cleanupMedia} from '@/server/media/service';
import {createObjectStore} from '@/server/media/store';
import {withContentActor} from '@/server/db/content-context';
import {renderLesson,assetPrintChecks,renderAssetPreview} from '@/server/render/service';
import {approveForTest,withdrawForTest} from './editorial-helpers';

// Rate-limit keys are unique per run so repeated local runs never share a budget.
const runId=randomUUID();
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'entrello-test'});
const admin=`render-admin-${randomUUID()}`,parent=`render-parent-${randomUUID()}`;
let topicId:string,lessonId:string,revisionId:string,pages:string[]=[];
const renderKey=async(kind:string)=>(await owner.query('SELECT object_key FROM lesson_render WHERE revision_id=$1 AND kind=$2',[revisionId,kind])).rows[0]?.object_key as string|undefined;
async function upload(width:number,height:number){
  const image=await sharp({create:{width,height,channels:3,background:'#fff8e6'}}).composite([{input:await sharp({create:{width:Math.round(width/2),height:Math.round(height/2),channels:3,background:'#2b304b'}}).png().toBuffer(),gravity:'centre'}]).png().toBuffer();
  return (await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'page.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
}
beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES('render-test','Render test') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('render-test',$1,'Printing') RETURNING id",[randomUUID()])).rows[0].id;
  pages=[await upload(1240,1754),await upload(1754,1240)];
  const doc=emptyLesson(topicId);doc.title='Shapes we can print';doc.objectives=['Name a circle'];doc.answers=['Plates are circles'];
  doc.pages=[{assetId:pages[0],alt:'Shape hunt worksheet'},{assetId:pages[1],alt:'Shape matching activity'}];
  ({lessonId,revisionId}=await createLesson(pool,admin,doc));
});
afterAll(async()=>{
  if(lessonId){await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=$1",[lessonId]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}}
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await owner.query('UPDATE media_deletion SET available_at=now() WHERE object_key LIKE $1',[`renders/%`]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});

describe('watermarked lesson rendering',()=>{
  it('renders a draft PDF for its editor, stores it privately and reuses it',async()=>{
    const first=await renderLesson(pool,store,admin,revisionId,'pdf',`test-admin-${runId}`);
    expect(first.mimeType).toBe('application/pdf');expect(first.filename).toBe('shapes-we-can-print-entrello.pdf');
    const doc=await PDFDocument.load(first.bytes);expect(doc.getPageCount()).toBe(2);
    const key=await renderKey('pdf');expect(key).toMatch(new RegExp(`^renders/${revisionId}/`));
    expect((await owner.query('SELECT FROM media_deletion WHERE object_key=$1',[key])).rowCount).toBe(0);
    expect((await fetch(`${process.env.S3_ENDPOINT}/entrello-test/${key}`)).status).toBe(403);
    const again=await renderLesson(pool,store,admin,revisionId,'pdf',`test-admin-${runId}`);
    expect(await renderKey('pdf')).toBe(key);expect(Buffer.compare(again.bytes,first.bytes)).toBe(0);
  });
  it('renders page images, previews and a separate parent guide',async()=>{
    const png=await renderLesson(pool,store,admin,revisionId,'page-2',`test-admin-${runId}`);
    const meta=await sharp(png.bytes).metadata();expect(meta.format).toBe('png');expect(meta.width).toBeGreaterThan(meta.height!);
    expect((await sharp((await renderLesson(pool,store,admin,revisionId,'preview-1',`test-admin-${runId}`)).bytes).metadata()).format).toBe('webp');
    const guide=await renderLesson(pool,store,admin,revisionId,'guide',`test-admin-${runId}`);
    expect(guide.filename).toContain('parent-guide');expect((await PDFDocument.load(guide.bytes)).getPageCount()).toBe(1);
  });
  it('re-renders after an edit and queues the replaced object for deletion',async()=>{
    const before=await renderKey('pdf'),snapshot=await getLesson(pool,admin,revisionId);
    await saveLesson(pool,admin,revisionId,{...snapshot.document,pages:[snapshot.document.pages[1],snapshot.document.pages[0]]},snapshot.editVersion);
    const updated=await renderLesson(pool,store,admin,revisionId,'pdf',`test-admin-${runId}`),doc=await PDFDocument.load(updated.bytes);
    expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
    expect(await renderKey('pdf')).not.toBe(before);
    expect((await owner.query('SELECT FROM media_deletion WHERE object_key=$1',[before])).rowCount).toBe(1);
  });
  it('refuses drafts to other parents and anonymous readers, including direct cache writes',async()=>{
    await expect(renderLesson(pool,store,parent,revisionId,'pdf','test-parent')).rejects.toMatchObject({status:404});
    await expect(renderLesson(pool,store,null,revisionId,'pdf',`test-anonymous-${runId}`)).rejects.toMatchObject({status:404});
    await expect(withContentActor(pool,parent,client=>client.query('SELECT reserve_render_object($1,$2)',[revisionId,`renders/${revisionId}/${randomUUID()}.pdf`]))).rejects.toMatchObject({code:'42501'});
    await expect(withContentActor(pool,null,client=>client.query('SELECT * FROM lesson_render WHERE revision_id=$1',[revisionId]))).resolves.toMatchObject({rowCount:0});
    await expect(renderAssetPreview(pool,store,parent,pages[0],0,1)).rejects.toMatchObject({status:404});
  });
  it('checks print quality for chosen pages in the studio',async()=>{
    const warnings=await assetPrintChecks(pool,store,admin,pages);
    expect(warnings.map(item=>item.kind)).toContain('duplex');
    expect((await sharp(await renderAssetPreview(pool,store,admin,pages[0],0,2)).metadata()).width).toBe(794);
  });
  it('serves approved public lessons anonymously with a watermarked thumbnail and stops after withdrawal',async()=>{
    await withContentActor(pool,admin,client=>approveForTest(client,revisionId));
    const pdf=await renderLesson(pool,store,null,revisionId,'pdf',`test-anonymous-${runId}`);
    expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(2);
    expect((await getAuthorisedAsset(pool,null,pages[0],'preview')).watermark).toBe(true);
    expect((await getAuthorisedAsset(pool,admin,pages[0],'preview')).watermark).toBe(false);
    await withContentActor(pool,admin,client=>withdrawForTest(client,revisionId));
    await expect(renderLesson(pool,store,null,revisionId,'pdf',`test-anonymous-${runId}`)).rejects.toMatchObject({status:404});
    await expect(renderLesson(pool,store,admin,revisionId,'pdf',`test-admin-${runId}`)).resolves.toMatchObject({mimeType:'application/pdf'});
  });
  it('queues stored renders when a draft revision is deleted',async()=>{
    const doc=emptyLesson(topicId);doc.title='Short-lived draft';doc.objectives=['Practise'];doc.pages=[{assetId:pages[0],alt:'Worksheet'}];
    const draft=await createLesson(pool,admin,doc);
    await renderLesson(pool,store,admin,draft.revisionId,'preview-1',`test-admin-${runId}`);
    const key=(await owner.query('SELECT object_key FROM lesson_render WHERE revision_id=$1',[draft.revisionId])).rows[0].object_key;
    await withContentActor(pool,admin,client=>client.query('DELETE FROM lesson WHERE id=$1',[draft.lessonId]));
    expect((await owner.query('SELECT FROM media_deletion WHERE object_key=$1',[key])).rowCount).toBe(1);
  });
});
