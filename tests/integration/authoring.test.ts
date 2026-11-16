import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {emptyLesson} from '@/features/authoring/document';
import {createLesson,getLesson,saveLesson,duplicateLesson} from '@/server/authoring/service';
import {ingestImage,getAuthorisedAsset,deleteAsset,cleanupMedia} from '@/server/media/service';
import {createObjectStore} from '@/server/media/store';
import {withContentActor} from '@/server/db/content-context';
import {approveForTest,withdrawForTest} from './editorial-helpers';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'entrello-test'});
const admin=`studio-${randomUUID()}`,parent=`reader-${randomUUID()}`;
let topicId:string,assetId:string,revisionId:string,lessonId:string;
beforeAll(async()=>{
  for(const id of [admin,parent]) await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query("INSERT INTO subject(id,name) VALUES('studio-test','Studio test') ON CONFLICT DO NOTHING");
  topicId=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES('studio-test',$1,'Creative learning') RETURNING id",[randomUUID()])).rows[0].id;
});
afterAll(async()=>{
  // Test-owned public history may be removed only by test owner, after unfreezing.
  if(lessonId){await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=$1",[lessonId]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}}
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,parent]]);
  await cleanupMedia(pool,store);
  if(topicId) await owner.query('DELETE FROM topic WHERE id=$1',[topicId]);
  await pool.end();await owner.end();store.close();
});
describe('real storage and transactional authoring',()=>{
  it('coordinates account erasure with an in-flight object write',async()=>{
    const actor=`upload-race-${randomUUID()}`;
    await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[actor,`${actor}@example.test`]);
    await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[actor]);
    let release!:()=>void,reached!:()=>void;const pause=new Promise<void>(resolve=>{release=resolve;}),entered=new Promise<void>(resolve=>{reached=resolve;});
    const keys:string[]=[];
    const controlled={...store,async put(key:string,body:Buffer,type:string){keys.push(key);if(keys.length===1){reached();await pause;}await store.put(key,body,type);}};
    const bytes=await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer();
    const upload=ingestImage(pool,controlled,actor,bytes,{contentType:'image/png',name:'race.png',origin:'human',rights:'Test original',licence:'Original'});
    await entered;let erased=false;
    const erasure=owner.query('DELETE FROM auth_user WHERE id=$1',[actor]).then(()=>{erased=true;});
    try{await new Promise(resolve=>setTimeout(resolve,100));expect(erased,'Erasure must wait until the upload releases its asset lock').toBe(false);}
    finally{release();await Promise.allSettled([upload,erasure]);await cleanupMedia(pool,store);}
    for(const key of keys)await expect(store.get(key)).rejects.toBeDefined();
  });
  it('uploads to private S3 with validated provenance and hides another parent\'s files',async()=>{
    const image=await sharp({create:{width:100,height:80,channels:3,background:'#ffe596'}}).png().toBuffer();
    const asset=await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'../learning.png',origin:'human',rights:'Created for this test',licence:'Original work'});
    assetId=asset.id;
    const visible=await getAuthorisedAsset(pool,admin,assetId,'preview');
    expect((await store.get(visible.key)).length).toBeGreaterThan(0);
    await expect(getAuthorisedAsset(pool,parent,assetId,'preview')).rejects.toMatchObject({status:404});
    await expect(getAuthorisedAsset(pool,null,assetId,'preview')).rejects.toMatchObject({status:404});
    expect((await fetch(`${process.env.S3_ENDPOINT}/entrello-test/${visible.key}`)).status).toBe(403);
  });
  it('restricts authoring to admins and rejects an invalid whole document before writing',async()=>{
    const doc=emptyLesson(topicId);doc.title='Discovering circles';doc.objectives=['Recognise a circle'];doc.pages=[{assetId,alt:'A complete circle worksheet'}];
    await expect(createLesson(pool,parent,doc)).rejects.toMatchObject({status:403});
    const created=await createLesson(pool,admin,doc);revisionId=created.revisionId;lessonId=created.lessonId;
    await expect(saveLesson(pool,admin,revisionId,{...doc,ageMin:2},0)).rejects.toMatchObject({status:400});
    expect((await getLesson(pool,admin,revisionId)).document.ageMin).toBe(3);
    await expect(deleteAsset(pool,admin,assetId)).rejects.toMatchObject({status:409});
  });
  it('saves two pages atomically and rejects stale edits without overwriting',async()=>{
    const saved=await getLesson(pool,admin,revisionId);
    const next={...saved.document,pages:[...saved.document.pages,{assetId,alt:'Second complete page'}]};
    expect((await saveLesson(pool,admin,revisionId,next,0)).editVersion).toBe(1);
    await expect(saveLesson(pool,admin,revisionId,{...next,title:'Stale title'},0)).rejects.toMatchObject({status:409});
    const reopened=await getLesson(pool,admin,revisionId);expect(reopened.document.pages).toHaveLength(2);expect(reopened.document.title).toBe('Discovering circles');
    await expect(saveLesson(pool,admin,revisionId,{...next,pages:[{assetId:randomUUID(),alt:'Missing page image'}]},1)).rejects.toBeDefined();
    expect((await getLesson(pool,admin,revisionId)).editVersion).toBe(1);
  });
  it('lets an admin change an approved lesson in place, logs it, duplicates exact images, and revokes public derivatives on withdrawal',async()=>{
    await withContentActor(pool,admin,client=>approveForTest(client,revisionId));
    expect((await getAuthorisedAsset(pool,null,assetId,'preview')).key).toBeTruthy();
    await expect(getAuthorisedAsset(pool,null,assetId,'original')).rejects.toMatchObject({status:404});
    const approved=await getLesson(pool,admin,revisionId);expect(approved).toMatchObject({live:true,changes:[]});
    // A live lesson stays complete.
    await expect(saveLesson(pool,admin,revisionId,{...approved.document,objectives:[]},approved.editVersion)).rejects.toMatchObject({message:'A published lesson needs at least one learning goal.'});
    await saveLesson(pool,admin,revisionId,{...approved.document,title:'Discovering circles together'},approved.editVersion);
    const live=await getLesson(pool,admin,revisionId);
    expect(live).toMatchObject({status:'approved',editVersion:approved.editVersion+1,document:{title:'Discovering circles together'},changes:[{fields:['title'],by_me:true}]});
    await expect(saveLesson(pool,admin,revisionId,approved.document,approved.editVersion)).rejects.toMatchObject({status:409});
    // Without the live-edit marker the database still refuses, and a lesson never gets a second version.
    await expect(withContentActor(pool,admin,client=>client.query("UPDATE lesson_revision SET title='Changed directly' WHERE id=$1",[revisionId]))).rejects.toMatchObject({code:'23514'});
    await expect(owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max) VALUES($1,1,'Second version',3,5)",[lessonId])).rejects.toMatchObject({code:'23505'});
    const copy=await duplicateLesson(pool,admin,revisionId);const draft=await getLesson(pool,admin,copy.revisionId);
    expect(copy.lessonId).not.toBe(lessonId);expect(draft.document.pages).toEqual(live.document.pages);expect(draft).toMatchObject({status:'draft',live:false,document:{title:'Discovering circles together'}});
    await withContentActor(pool,admin,client=>withdrawForTest(client,revisionId));
    await expect(getAuthorisedAsset(pool,null,assetId,'preview')).rejects.toMatchObject({status:404});
  });
  it('queues physical deletion durably and cleans abandoned partial uploads',async()=>{
    const image=await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer();
    const temporary=await ingestImage(pool,store,admin,image,{contentType:'image/png',name:'cleanup.png',origin:'human',rights:'Test original',licence:'Original work'});
    const key=(await getAuthorisedAsset(pool,admin,temporary.id,'original')).key;
    await deleteAsset(pool,admin,temporary.id);await cleanupMedia(pool,store);
    await expect(store.get(key)).rejects.toBeDefined();
    const prefix=`media/${randomUUID()}`;
    await owner.query("INSERT INTO media_asset(owner_id,original_key,preview_key,filename,origin,rights,licence,created_at) VALUES($1,$2,$3,'abandoned','human','Test','Original',now()-interval '2 hours')",[admin,`${prefix}/original.webp`,`${prefix}/preview.webp`]);
    await store.put(`${prefix}/original.webp`,Buffer.from('partial'),'image/webp');
    await cleanupMedia(pool,store);await expect(store.get(`${prefix}/original.webp`)).rejects.toBeDefined();
  });
  it('preserves earlier layouts when copying and archives their text before replacement',async()=>{
    const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,topicId])).rows[0].id;
    const revision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives) VALUES($1,1,'Earlier lesson',3,13,$2) RETURNING id",[lesson,JSON.stringify(['Find circles'])])).rows[0].id;
    const bytes=await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer();
    const earlierAsset=await ingestImage(pool,store,admin,bytes,{contentType:'image/png',name:'earlier-image.png',origin:'human',rights:'Test original',licence:'Original'});
    await owner.query('INSERT INTO revision_asset(revision_id,asset_id) VALUES($1,$2)',[revision,earlierAsset.id]);
    const oldContent={blocks:[{type:'explanation',text:'Preserve this earlier lesson text'},{type:'illustration',assetId:earlierAsset.id,alt:'Earlier picture'}]};
    await owner.query('INSERT INTO lesson_page(revision_id,page_number,content) VALUES($1,1,$2)',[revision,oldContent]);
    const before=await getLesson(pool,admin,revision);expect(before.legacyPages).toHaveLength(1);expect(before.document.pages[0].assetId).toBe('');
    const copied=await duplicateLesson(pool,admin,revision);expect((await getLesson(pool,admin,copied.revisionId)).legacyPages).toHaveLength(1);
    await saveLesson(pool,admin,revision,{...before.document,pages:[{assetId,alt:'Complete replacement worksheet'}]},0);
    const after=await getLesson(pool,admin,revision);expect(after.legacyPages).toHaveLength(0);expect(after.document.pages).toEqual([{assetId,alt:'Complete replacement worksheet'}]);
    expect((await owner.query('SELECT pages FROM legacy_page_archive WHERE revision_id=$1',[revision])).rows[0].pages[0].content).toEqual(oldContent);
    const actual=(await owner.query('SELECT asset_id,orientation FROM lesson_page WHERE revision_id=$1',[revision])).rows[0];expect(actual.asset_id).toBe(assetId);expect(actual.orientation).toBe('landscape');
    await expect(deleteAsset(pool,admin,earlierAsset.id)).rejects.toMatchObject({status:409});
    expect((await owner.query('SELECT asset_id FROM revision_asset WHERE revision_id=$1',[copied.revisionId])).rows.map(row=>row.asset_id)).toContain(earlierAsset.id);
    await owner.query('DELETE FROM lesson_revision WHERE id=$1',[copied.revisionId]);
    expect((await owner.query('SELECT asset_id FROM legacy_archive_asset WHERE revision_id=$1',[revision])).rows.map(row=>row.asset_id)).toContain(earlierAsset.id);
    await expect(deleteAsset(pool,admin,earlierAsset.id)).rejects.toMatchObject({status:409});
  });
});
