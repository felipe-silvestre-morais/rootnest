import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {createPool} from '@/server/db/connection';
import {createObjectStore} from '@/server/media/store';
import {cleanupMedia,deleteAsset,ingestImage} from '@/server/media/service';
import {withContentActor} from '@/server/db/content-context';
import {emptyLesson} from '@/features/authoring/document';
import {createLesson} from '@/server/authoring/service';
import {adminPost,adminPosts,blogAttachmentOptions,blogImageKey,createPost,deletePost,publishedPosts,readPost,savePost,setHeart,setPostPublished} from '@/server/blog/service';
import {approveForTest} from './editorial-helpers';
import {readAiConfig} from '@/config/ai';
import {createFakeProvider} from '@/server/ai/fake';
import {draftPostWithAi} from '@/server/blog/ai';

if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use isolated test DB.');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const store=createObjectStore({...process.env,S3_BUCKET:'rootnest-test'});
const run=randomUUID().slice(0,8),admin=`blog-admin-${run}`,moderator=`blog-mod-${run}`,parent=`blog-parent-${run}`,users=[admin,moderator,parent],subject=`blog-${run}`;
const lessons:string[]=[],posts:string[]=[];
let cover:string,publicLesson:string,privateLesson:string;
const picture=async(actor:string)=>(await ingestImage(pool,store,actor,await sharp({create:{width:640,height:427,channels:3,background:'#eae4ff'}}).png().toBuffer(),{contentType:'image/png',name:'blog.png',origin:'human',rights:'Created for this test',licence:'Original work'})).id;
const doc=(extra:Record<string,unknown>={})=>({title:`Spring lessons ${run}`,summary:'Three new lessons for spring.',body:`## New this week\n\nTry **leaf rubbing**.\n\n![Leaves](image:${cover} "Autumn leaves")`,category:'new-lessons',coverAssetId:cover,items:[{kind:'lesson',id:publicLesson}],...extra});

beforeAll(async()=>{
  for(const id of users)await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);await owner.query("UPDATE app_profile SET role='moderator' WHERE user_id=$1",[moderator]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);
  const topic=(await owner.query('INSERT INTO topic(subject_id,slug,title) VALUES($1,$2,$2) RETURNING id',[subject,'leaves'])).rows[0].id as string;
  const page=await picture(admin);
  const make=async(title:string,visibility:'public'|'private')=>{const created=await createLesson(pool,admin,{...emptyLesson(topic),title,ageMin:5,ageMax:7,objectives:['Explore together'],parentGuidance:'Talk about it together.',pages:[{assetId:page,alt:'A complete lesson page'}]});
    lessons.push(created.lessonId);await withContentActor(pool,admin,client=>approveForTest(client,created.revisionId,visibility));return created.lessonId;};
  publicLesson=await make(`Leaf rubbing ${run}`,'public');privateLesson=await make(`Hidden ${run}`,'private');
  cover=await picture(moderator);
});
afterAll(async()=>{
  await owner.query('DELETE FROM blog_post WHERE id=ANY($1)',[posts]);
  await owner.query('DELETE FROM blog_ai_draft WHERE author_id=ANY($1)',[users]);
  await owner.query('ALTER TABLE lesson_revision DISABLE TRIGGER USER');
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessons]);}finally{await owner.query('ALTER TABLE lesson_revision ENABLE TRIGGER USER');}
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[users]);
  await cleanupMedia(pool,store);
  await owner.query('DELETE FROM topic WHERE subject_id=$1',[subject]);await owner.query('DELETE FROM subject WHERE id=$1',[subject]);
  await pool.end();await owner.end();store.close();
});

describe('the blog',()=>{
  it('lets a moderator write a draft that only staff can see',async()=>{
    const {id}=await createPost(pool,moderator,doc());posts.push(id);
    expect(await readPost(pool,null,id)).toBeNull();
    expect(await readPost(pool,parent,id)).toBeNull();
    await expect(blogImageKey(pool,null,id,cover,'original')).rejects.toMatchObject({status:404});
    const draft=await readPost(pool,admin,id);
    expect(draft).toMatchObject({status:'draft',title:`Spring lessons ${run}`,coverAssetId:cover});
    expect(draft!.lessons.map(card=>card.lessonId)).toEqual([publicLesson]);
    expect((await adminPosts(pool,admin)).find(row=>row.id===id)).toMatchObject({status:'draft',items:1,updatedBy:moderator});
    expect((await adminPosts(pool,moderator)).find(row=>row.id===id)).toMatchObject({status:'draft',updatedBy:null});
    expect((await adminPost(pool,moderator,id)).labels).toEqual([expect.objectContaining({kind:'lesson',id:publicLesson,title:`Leaf rubbing ${run}`,available:true})]);
    expect((await publishedPosts(pool)).posts.some(post=>post.id===id)).toBe(false);
  });
  it('publishes when the post is ready, and then everyone can read it and its pictures',async()=>{
    const {id,editVersion}=await createPost(pool,admin,doc({summary:''}));posts.push(id);
    await expect(setPostPublished(pool,admin,id,true)).rejects.toMatchObject({status:400});
    const saved=await savePost(pool,admin,id,doc(),editVersion);
    expect(await setPostPublished(pool,moderator,id,true)).toMatchObject({status:'published',editVersion:saved.editVersion+1});
    const post=await readPost(pool,null,id);
    expect(post).toMatchObject({status:'published',category:'new-lessons',minutes:1});
    expect(post!.lessons[0].title).toBe(`Leaf rubbing ${run}`);
    expect(await blogImageKey(pool,null,id,cover,'original')).toBe(`media/${cover}/original.webp`);
    expect((await publishedPosts(pool,{category:'new-lessons'})).posts[0].id).toBe(id);
    expect((await publishedPosts(pool,{category:'tips'})).posts.some(item=>item.id===id)).toBe(false);
    // Unpublishing hides it again; publishing again keeps the first date.
    const first=post!.publishedAt;
    await setPostPublished(pool,admin,id,false);
    expect(await readPost(pool,null,id)).toBeNull();
    await setPostPublished(pool,admin,id,true);
    expect((await readPost(pool,null,id))!.publishedAt).toBe(first);
    // A published post must stay readable.
    const {editVersion:now}=await adminPost(pool,admin,id);
    await expect(savePost(pool,admin,id,doc({summary:''}),now)).rejects.toMatchObject({status:400});
  });
  it('refuses private lessons, unknown pictures and stale saves',async()=>{
    await expect(createPost(pool,admin,doc({items:[{kind:'lesson',id:privateLesson}]}))).rejects.toMatchObject({status:400});
    await expect(createPost(pool,admin,doc({coverAssetId:randomUUID()}))).rejects.toMatchObject({status:400});
    const {id}=await createPost(pool,admin,doc());posts.push(id);
    await savePost(pool,moderator,id,doc({title:'First'}),0);
    await expect(savePost(pool,admin,id,doc({title:'Second'}),0)).rejects.toMatchObject({status:409});
    // Another member of staff can keep a picture that is already in the post, even one they did not upload.
    expect(await savePost(pool,admin,id,doc({title:'Third'}),1)).toEqual({editVersion:2});
  });
  it('keeps the blog to staff, even when asked directly',async()=>{
    await expect(createPost(pool,parent,doc())).rejects.toMatchObject({status:403});
    await expect(adminPosts(pool,parent)).rejects.toMatchObject({status:403});
    await expect(blogAttachmentOptions(pool,parent,'')).rejects.toMatchObject({status:403});
    await expect(withContentActor(pool,parent,client=>client.query("INSERT INTO blog_post(title,author_id,status) VALUES('x',app_actor(),'published')"))).rejects.toBeDefined();
    const {id}=await createPost(pool,admin,doc());posts.push(id);
    expect(await withContentActor(pool,parent,async client=>(await client.query("UPDATE blog_post SET title='hacked' WHERE id=$1",[id])).rowCount)).toBe(0);
    await expect(deletePost(pool,parent,id)).rejects.toMatchObject({status:403});
    // Pictures in a post cannot be deleted from the media library.
    await expect(deleteAsset(pool,moderator,cover)).rejects.toMatchObject({status:409});
    await deletePost(pool,admin,id);
    expect((await owner.query('SELECT count(*)::int AS n FROM blog_post_asset WHERE post_id=$1',[id])).rows[0].n).toBe(0);
  });
  it('offers public lessons to attach',async()=>{
    const options=await blogAttachmentOptions(pool,moderator,`Leaf rubbing ${run}`);
    expect(options.find(option=>option.kind==='lesson')).toMatchObject({id:publicLesson,available:true});
    expect(options.some(option=>option.id===privateLesson)).toBe(false);
  });
  it('names the author on published posts only',async()=>{
    const {id}=await createPost(pool,moderator,doc());posts.push(id);
    expect((await readPost(pool,admin,id))!.authorName).toBe(moderator);
    expect((await withContentActor(pool,null,client=>client.query('SELECT blog_author_name($1) AS name',[id]))).rows[0].name).toBeNull();
    await setPostPublished(pool,admin,id,true);
    expect((await readPost(pool,null,id))!.authorName).toBe(moderator);
  });
  it('drafts a post with AI, inside the budget and the blog rules',async()=>{
    const config=readAiConfig({...process.env,NODE_ENV:'test',AI_PROVIDER:'fake',AI_PILOT_ENABLED:'true'}),ctx={pool,provider:createFakeProvider(),config};
    const input={prompt:'Tell parents about our new leaf rubbing lesson.',category:'new-lessons',items:[{kind:'lesson',id:publicLesson},{kind:'lesson',id:privateLesson}]};
    const before=Number((await withContentActor(pool,admin,client=>client.query("SELECT ai_month_spend('fake') AS n"))).rows[0].n);
    const draft=await draftPostWithAi(ctx,moderator,input);
    expect(draft).toMatchObject({title:'News about tell parents about our new leaf rubbing lesson',category:'news'});
    // Only the attached public lesson becomes a card; pictures and unknown cards are dropped.
    expect(draft.body).toContain(`[[lesson:${publicLesson}]]`);
    expect(draft.body).not.toMatch(/image:|11111111-1111/);
    const row=(await owner.query('SELECT status,cost_usd::float AS cost FROM blog_ai_draft WHERE author_id=$1',[moderator])).rows[0];
    expect(row.status).toBe('succeeded');expect(row.cost).toBeGreaterThan(0);
    expect(Number((await withContentActor(pool,admin,client=>client.query("SELECT ai_month_spend('fake') AS n"))).rows[0].n)).toBeCloseTo(before+row.cost,6);
    expect((await withContentActor(pool,parent,client=>client.query("SELECT ai_month_spend('fake') AS n"))).rows[0].n).toBeNull();
    // Staff only, stops when the pilot is paused or off, and refuses a request with too little to go on.
    await expect(draftPostWithAi(ctx,parent,input)).rejects.toMatchObject({status:403});
    await expect(draftPostWithAi(ctx,moderator,{...input,prompt:'hi'})).rejects.toMatchObject({status:400});
    await expect(draftPostWithAi({...ctx,config:{...config,enabled:false}},moderator,input)).rejects.toMatchObject({status:409});
    await owner.query('UPDATE ai_pilot_control SET paused=true');
    try{await expect(draftPostWithAi(ctx,moderator,input)).rejects.toMatchObject({status:409});}finally{await owner.query('UPDATE ai_pilot_control SET paused=false');}
    await expect(draftPostWithAi({...ctx,config:{...config,monthlyBudgetUsd:0}},moderator,input)).rejects.toMatchObject({status:409});
  });
  it('lets families give a published post a heart, once each',async()=>{
    const {id}=await createPost(pool,admin,doc());posts.push(id);
    await expect(setHeart(pool,parent,id,true)).rejects.toMatchObject({status:404});
    await setPostPublished(pool,admin,id,true);
    expect(await setHeart(pool,parent,id,true)).toEqual({hearted:true,hearts:1});
    expect(await setHeart(pool,parent,id,true)).toEqual({hearted:true,hearts:1});
    expect(await setHeart(pool,moderator,id,true)).toEqual({hearted:true,hearts:2});
    expect(await readPost(pool,parent,id)).toMatchObject({hearts:2,hearted:true});
    expect(await readPost(pool,null,id)).toMatchObject({hearts:2,hearted:false});
    expect((await publishedPosts(pool)).posts.find(post=>post.id===id)?.hearts).toBe(2);
    // Who gave a heart stays private: others cannot read or remove it.
    expect((await withContentActor(pool,moderator,client=>client.query('SELECT user_id FROM blog_post_heart WHERE post_id=$1',[id]))).rows).toEqual([{user_id:moderator}]);
    expect(await withContentActor(pool,admin,async client=>(await client.query('DELETE FROM blog_post_heart WHERE post_id=$1',[id])).rowCount)).toBe(0);
    expect(await setHeart(pool,parent,id,false)).toEqual({hearted:false,hearts:1});
    // A draft's hearts are hidden again.
    await setPostPublished(pool,admin,id,false);
    expect((await withContentActor(pool,parent,client=>client.query('SELECT blog_heart_count($1) AS n',[id]))).rows[0].n).toBe(0);
  });
});
