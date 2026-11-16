import type {Pool,PoolClient,QueryResultRow} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {noFilters} from '@/features/catalogue/filters';
import {blogImages,readyToPublish,validateBlogDocument,type BlogCategory,type BlogDocument,type BlogItem} from '@/features/blog/document';
import {plainText,readingMinutes} from '@/features/blog/format';
import {withContentActor} from '../db/content-context';
import {assertReviewer} from '../editorial/service';
import {currentLessonCards,searchCatalogue,type CatalogueLesson} from '../catalogue/service';
import {browsePaths,currentPathViews,type PathView} from '../paths/service';

// The Rootnest blog (migration 0066). Moderators and administrators write posts; everyone reads published ones.
// Row security decides who sees drafts; these functions add the checks a person needs a clear message for.
export const BLOG_PAGE_SIZE=12;
export type BlogSummary={id:string;title:string;summary:string;category:BlogCategory;coverAssetId:string|null;publishedAt:string|null;minutes:number;hearts:number};
export type BlogPost=BlogSummary&BlogDocument&{status:'draft'|'published';updatedAt:string;editVersion:number;authorName:string|null;hearted:boolean;lessons:CatalogueLesson[];paths:PathView[]};
export type AdminBlogItem=BlogItem&{title:string;detail:string;available:boolean};
export type AdminBlogRow=BlogSummary&{status:'draft'|'published';updatedAt:string;updatedBy:string|null;items:number};

const iso=(value:unknown)=>value?new Date(value as string).toISOString():null;
const summaryFrom=(row:QueryResultRow):BlogSummary=>({id:row.id,title:row.title,summary:row.summary,category:row.category,coverAssetId:row.cover_asset_id??null,publishedAt:iso(row.published_at),minutes:readingMinutes(row.body??''),hearts:row.hearts??0});

// Published posts, newest first, optionally of one kind.
export async function publishedPosts(pool:Pool,{category=null,page=1}:{category?:BlogCategory|null;page?:number}={}){
  return withContentActor(pool,null,async client=>{
    const offset=(Math.max(1,page)-1)*BLOG_PAGE_SIZE;
    const rows=(await client.query(`SELECT id,title,summary,category,cover_asset_id,published_at,body,blog_heart_count(id) AS hearts,count(*) OVER()::int AS total FROM blog_post
      WHERE status='published' AND ($1::text IS NULL OR category=$1) ORDER BY published_at DESC,id LIMIT ${BLOG_PAGE_SIZE} OFFSET $2`,[category,offset])).rows;
    const total=rows[0]?.total??(await client.query(`SELECT count(*)::int AS n FROM blog_post WHERE status='published' AND ($1::text IS NULL OR category=$1)`,[category])).rows[0].n as number;
    return {posts:rows.map(summaryFrom),total,pages:Math.max(1,Math.ceil(total/BLOG_PAGE_SIZE))};
  },'blog');
}
export async function latestPosts(pool:Pool,limit=3,except:string|null=null){
  return withContentActor(pool,null,async client=>(await client.query(`SELECT id,title,summary,category,cover_asset_id,published_at,body,blog_heart_count(id) AS hearts FROM blog_post WHERE status='published' AND ($1::uuid IS NULL OR id<>$1) ORDER BY published_at DESC LIMIT $2`,[except,limit])).rows.map(summaryFrom),'blog');
}

async function itemsOf(client:PoolClient,id:string):Promise<BlogItem[]>{
  return (await client.query('SELECT lesson_id,path_id FROM blog_post_item WHERE post_id=$1 ORDER BY position',[id])).rows.map(row=>row.lesson_id?{kind:'lesson',id:row.lesson_id}:{kind:'path',id:row.path_id});
}
// Cards for a post's lessons and paths, in the order the author chose. Ones no longer public are left out.
async function cardsFor(client:PoolClient,items:BlogItem[]){
  const lessonIds=items.filter(item=>item.kind==='lesson').map(item=>item.id),pathIds=items.filter(item=>item.kind==='path').map(item=>item.id);
  const lessons=new Map((await currentLessonCards(client,lessonIds)).map(card=>[card.lessonId,card]));
  const paths=new Map((await currentPathViews(client,pathIds)).map(view=>[view.pathId,view]));
  return {lessons,paths};
}
// One post as the reader may see it: everyone sees published posts, staff also see drafts (as a preview).
export async function readPost(pool:Pool,actor:string|null,id:string):Promise<BlogPost|null>{
  return withContentActor(pool,actor,async client=>{
    const row=(await client.query('SELECT *,blog_author_name(id) AS author_name,blog_heart_count(id) AS hearts,EXISTS(SELECT 1 FROM blog_post_heart h WHERE h.post_id=blog_post.id AND h.user_id=app_actor()) AS hearted FROM blog_post WHERE id=$1',[id])).rows[0];
    if(!row)return null;
    const items=await itemsOf(client,id),{lessons,paths}=await cardsFor(client,items);
    return {...summaryFrom(row),body:row.body,status:row.status,updatedAt:iso(row.updated_at)!,editVersion:row.edit_version,authorName:row.author_name??null,hearted:!!row.hearted,coverAssetId:row.cover_asset_id??null,items,
      lessons:items.flatMap(item=>item.kind==='lesson'&&lessons.has(item.id)?[lessons.get(item.id)!]:[]),paths:items.flatMap(item=>item.kind==='path'&&paths.has(item.id)?[paths.get(item.id)!]:[])};
  },'blog');
}

// Staff: every post, drafts first, then newest.
export async function adminPosts(pool:Pool,actor:string):Promise<AdminBlogRow[]>{
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    return (await client.query(`SELECT b.*,blog_heart_count(b.id) AS hearts,CASE WHEN b.updated_by IS NOT NULL THEN admin_account_name(b.updated_by) END AS updated_by_name,(SELECT count(*)::int FROM blog_post_item i WHERE i.post_id=b.id) AS items FROM blog_post b
      ORDER BY b.status='published',coalesce(b.published_at,b.updated_at) DESC LIMIT 200`)).rows.map(row=>({...summaryFrom(row),status:row.status,updatedAt:iso(row.updated_at)!,updatedBy:row.updated_by_name??null,items:row.items}));
  },'blog');
}
// The editor's view of a post: the document, plus a label for each attached lesson or path.
export async function adminPost(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=(await client.query('SELECT *,blog_author_name(id) AS author_name FROM blog_post WHERE id=$1',[id])).rows[0];
    if(!row)throw new ContentError('This post could not be found.',404);
    const items=await itemsOf(client,id);
    return {id,authorName:(row.author_name??null) as string|null,status:row.status as 'draft'|'published',publishedAt:iso(row.published_at),updatedAt:iso(row.updated_at)!,editVersion:row.edit_version as number,savedImages:(await client.query('SELECT asset_id FROM blog_post_asset WHERE post_id=$1',[id])).rows.map(r=>r.asset_id as string),
      document:{title:row.title,summary:row.summary,body:row.body,category:row.category,coverAssetId:row.cover_asset_id??null,items} as BlogDocument,labels:await labelsFor(client,items)};
  },'blog');
}
async function labelsFor(client:PoolClient,items:BlogItem[]):Promise<AdminBlogItem[]>{
  const {lessons,paths}=await cardsFor(client,items);
  return items.map(item=>{
    if(item.kind==='lesson'){const card=lessons.get(item.id);return card?{...item,title:card.title,detail:`Lesson · ${card.subject} · ages ${card.ageMin}–${card.ageMax}`,available:true}:{...item,title:'A lesson that is no longer public',detail:'It will not show. Remove it or publish the lesson again.',available:false};}
    const view=paths.get(item.id);return view?{...item,title:view.title,detail:`Learning path · ${view.items.length} lessons · ages ${view.ageMin}–${view.ageMax}`,available:true}:{...item,title:'A path that is no longer public',detail:'It will not show. Remove it or publish the path again.',available:false};
  });
}

// Lessons and paths staff may add to a post: anything families can see now.
export async function blogAttachmentOptions(pool:Pool,actor:string,q:string){
  await withContentActor(pool,actor,assertReviewer,'blog');
  const query=q.trim().slice(0,100),[catalogue,paths]=await Promise.all([searchCatalogue(pool,{...noFilters,q:query}),browsePaths(pool,{q:query||undefined})]);
  return [...catalogue.lessons.slice(0,8).map(card=>({kind:'lesson' as const,id:card.lessonId,title:card.title,detail:`Lesson · ${card.subject} · ages ${card.ageMin}–${card.ageMax}`,available:true})),
    ...paths.slice(0,6).map(view=>({kind:'path' as const,id:view.pathId,title:view.title,detail:`Learning path · ${view.items.length} lessons · ages ${view.ageMin}–${view.ageMax}`,available:true}))];
}

// Writes the document's fields, pictures and cards. Pictures must be ready and either already in this post or
// readable by the person saving; lessons and paths must be public.
async function writeDocument(client:PoolClient,id:string,doc:BlogDocument){
  const images=blogImages(doc);
  if(images.length){
    const known=new Set((await client.query("SELECT a.asset_id AS id FROM blog_post_asset a JOIN media_asset m ON m.id=a.asset_id WHERE a.post_id=$1 AND m.state='ready' UNION SELECT id FROM media_asset WHERE id=ANY($2::uuid[]) AND state='ready'",[id,images])).rows.map(row=>row.id as string));
    if(images.some(image=>!known.has(image)))throw new ContentError('One of the pictures could not be found. Upload it again.');
  }
  const {lessons,paths}=await cardsFor(client,doc.items);
  const missing=doc.items.find(item=>!(item.kind==='lesson'?lessons:paths).has(item.id));
  if(missing)throw new ContentError(`One of the ${missing.kind==='lesson'?'lessons':'paths'} is not public any more. Remove it before saving.`);
  await client.query('UPDATE blog_post SET cover_asset_id=$2 WHERE id=$1 AND cover_asset_id IS DISTINCT FROM $2',[id,doc.coverAssetId]);
  await client.query('DELETE FROM blog_post_asset WHERE post_id=$1',[id]);
  if(images.length)await client.query('INSERT INTO blog_post_asset(post_id,asset_id) SELECT $1,unnest($2::uuid[])',[id,images]);
  await client.query('DELETE FROM blog_post_item WHERE post_id=$1',[id]);
  for(const [position,item] of doc.items.entries())await client.query('INSERT INTO blog_post_item(post_id,position,lesson_id,path_id) VALUES($1,$2,$3,$4)',[id,position,item.kind==='lesson'?item.id:null,item.kind==='path'?item.id:null]);
}
export async function createPost(pool:Pool,actor:string,input:unknown){
  const doc=validateBlogDocument(input);
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const id=(await client.query('INSERT INTO blog_post(title,summary,body,category,author_id) VALUES($1,$2,$3,$4,app_actor()) RETURNING id',[doc.title,doc.summary,doc.body,doc.category])).rows[0].id as string;
    await writeDocument(client,id,doc);
    return {id,editVersion:0};
  },'blog');
}
// Saves over the version the editor loaded; if someone else saved first, nothing changes and the editor is told.
export async function savePost(pool:Pool,actor:string,id:string,input:unknown,editVersion:unknown){
  const doc=validateBlogDocument(input);
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=(await client.query('SELECT status,edit_version FROM blog_post WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!row)throw new ContentError('This post could not be found.',404);
    if(row.edit_version!==editVersion)throw new ContentError('Someone else saved this post since you opened it. Copy your changes, then reload the page.',409);
    if(row.status==='published'){const problem=readyToPublish(doc);if(problem)throw new ContentError(`This post is published. ${problem}`);}
    await client.query('UPDATE blog_post SET title=$2,summary=$3,body=$4,category=$5,edit_version=edit_version+1 WHERE id=$1',[id,doc.title,doc.summary,doc.body,doc.category]);
    await writeDocument(client,id,doc);
    return {editVersion:row.edit_version+1 as number};
  },'blog');
}
export async function setPostPublished(pool:Pool,actor:string,id:string,publish:boolean){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=(await client.query('SELECT * FROM blog_post WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!row)throw new ContentError('This post could not be found.',404);
    if(publish){const problem=readyToPublish({title:row.title,summary:row.summary,body:row.body,category:row.category,coverAssetId:row.cover_asset_id,items:await itemsOf(client,id)});if(problem)throw new ContentError(problem);}
    const updated=(await client.query('UPDATE blog_post SET status=$2,edit_version=edit_version+1 WHERE id=$1 RETURNING status,published_at,edit_version',[id,publish?'published':'draft'])).rows[0];
    return {status:updated.status as 'draft'|'published',publishedAt:iso(updated.published_at),editVersion:updated.edit_version as number};
  },'blog');
}
// Deleting removes the post and its cards; its pictures are no longer kept and cleanup removes them later.
export async function deletePost(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    if(!(await client.query('DELETE FROM blog_post WHERE id=$1',[id])).rowCount)throw new ContentError('This post could not be found.',404);
  },'blog');
}
export async function blogImageKey(pool:Pool,actor:string|null,postId:string,assetId:string,variant:'preview'|'original'){
  return withContentActor(pool,actor,async client=>{
    const key=(await client.query('SELECT blog_image_key($1,$2,$3) AS key',[postId,assetId,variant])).rows[0]?.key as string|null;
    if(!key)throw new ContentError('This picture is not available.',404);
    return key;
  },'blog');
}
// For search engines: published posts and when they last changed.
export async function blogSitemap(pool:Pool){
  return withContentActor(pool,null,async client=>(await client.query("SELECT id,title,updated_at FROM blog_post WHERE status='published' ORDER BY published_at DESC LIMIT 1000")).rows.map(row=>({id:row.id as string,title:row.title as string,updated:new Date(row.updated_at)})),'blog');
}
export const blogExcerpt=(body:string,length=160)=>{const text=plainText(body).replace(/\s+/g,' ').trim();return text.length>length?`${text.slice(0,length).replace(/\s+\S*$/,'')}…`:text;};
// A family's heart on a published post. Giving one twice, or taking back one never given, changes nothing.
export async function setHeart(pool:Pool,actor:string,id:string,hearted:boolean){
  return withContentActor(pool,actor,async client=>{
    const post=(await client.query("SELECT 1 FROM blog_post WHERE id=$1 AND status='published'",[id])).rows[0];
    if(!post)throw new ContentError('This post could not be found.',404);
    if(hearted)await client.query('INSERT INTO blog_post_heart(post_id,user_id) VALUES($1,app_actor()) ON CONFLICT DO NOTHING',[id]);
    else await client.query('DELETE FROM blog_post_heart WHERE post_id=$1 AND user_id=app_actor()',[id]);
    return {hearted,hearts:(await client.query('SELECT blog_heart_count($1) AS n',[id])).rows[0].n as number};
  },'blog');
}
