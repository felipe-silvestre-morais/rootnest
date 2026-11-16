/* eslint-disable @next/next/no-img-element -- Blog pictures are served by the blog's authorised image route. */
import Link from 'next/link';
import {ArrowLeft,ArrowRight,Pencil} from 'lucide-react';
import {blogDate,blogImageSrc,blogPath,BLOG_ARCHIVE} from '@/features/blog/document';
import {bodyCards} from '@/features/blog/format';
import type {BlogPost,BlogSummary} from '@/server/blog/service';
import {siteOrigin} from '@/config/site';
import {BlogBody} from './blog-body';
import {BlogCard,BlogCover,BlogMeta,CategoryPill} from './blog-card';
import {LessonCard} from '../lesson-card';
import {PathCard} from '../paths/path-card';
import {ShareButton} from '../catalogue/share-button';
import {StructuredData} from '../structured-data';
import {HeartButton} from './heart-button';
import styles from './blog.module.css';

// One post, laid out for reading. The blog home shows the newest post this way, and each post has its own page.
// Cards placed in the text show there; the rest of the post's lessons and paths follow the text.
export function BlogArticle({post,staff,signedIn,more,home=false}:{post:BlogPost;staff:boolean;signedIn:boolean;more:BlogSummary[];home?:boolean}){
  const origin=siteOrigin(),path=blogPath(post.title,post.id);
  const lessons=new Map(post.lessons.map(lesson=>[lesson.lessonId,lesson])),paths=new Map(post.paths.map(view=>[view.pathId,view]));
  const placed=new Set(bodyCards(post.body).map(card=>`${card.kind}:${card.id}`));
  const after=post.items.filter(item=>!placed.has(`${item.kind}:${item.id}`)&&(item.kind==='lesson'?lessons:paths).has(item.id));
  const card=(kind:'lesson'|'path',id:string)=>{if(kind==='lesson'){const lesson=lessons.get(id);return lesson?<LessonCard lesson={lesson}/>:null;}const view=paths.get(id);return view?<PathCard path={view}/>:null;};
  const author=post.authorName,hearts={hearts:post.hearts,hearted:post.hearted};
  return <article className={styles.article}>
    {post.status==='published'&&<StructuredData data={{'@context':'https://schema.org','@type':'BlogPosting',headline:post.title,description:post.summary,datePublished:post.publishedAt,dateModified:post.updatedAt,
      url:`${origin}${path}`,image:post.coverAssetId?`${origin}${blogImageSrc(post.id,post.coverAssetId)}`:undefined,
      author:author?{'@type':'Person',name:author,worksFor:{'@type':'Organization',name:'Rootnest'}}:{'@type':'Organization',name:'Rootnest'},publisher:{'@type':'Organization',name:'Rootnest'},inLanguage:'en-GB'}}/>}
    {staff&&<div className={styles.draftBanner} role="note"><span>{post.status==='draft'?'Draft preview. Only moderators and administrators can see this post.':`Published ${post.publishedAt?blogDate(post.publishedAt):''}. You see an edit link because you are staff.`}</span>
      <Link href={`/admin/blog/${post.id}`}><Pencil size={14} aria-hidden="true"/> Edit this post</Link></div>}
    {!home&&<Link className={styles.back} href="/blog"><ArrowLeft size={16} aria-hidden="true"/>The blog</Link>}
    <header className={styles.articleHead}>
      <div className={styles.headTop}>{home&&<span className={styles.latest}>Latest post</span>}<CategoryPill category={post.category}/></div>
      <h1 className={styles.articleTitle}>{home?<Link href={path}>{post.title}</Link>:post.title}</h1>
      {post.summary&&<p className={styles.lead}>{post.summary}</p>}
      <div className={styles.details}>
        <p className={styles.byline}>{author&&<>By <strong>{author}</strong><span aria-hidden="true">·</span></>}<strong>The Rootnest team</strong></p>
        <BlogMeta post={post} showHearts={false}/>
        {post.status==='published'&&<span className={styles.detailActions}><HeartButton postId={post.id} initial={hearts} signedIn={signedIn} returnTo={path}/><ShareButton path={path} title={post.title} label="Share" text="Have a look at this on Rootnest"/></span>}
      </div>
    </header>
    {post.coverAssetId&&<BlogCover post={post} size="full" className={styles.articleCover}/>}
    <div className={styles.articleBody}>
      <BlogBody body={post.body} card={card} picture={(assetId,alt)=><img src={blogImageSrc(post.id,assetId)} alt={alt} loading="lazy" decoding="async"/>}/>
      {post.status==='published'&&<div className={styles.enjoyed}><p>Enjoyed this post? Give it a heart so we know what to write more of.</p><HeartButton postId={post.id} initial={hearts} signedIn={signedIn} returnTo={path}/></div>}
    </div>
    {after.length>0&&<section className={styles.attached} aria-labelledby={`in-post-${post.id}`}><h2 id={`in-post-${post.id}`}>{placed.size?'Also in this post':after.length===1?(after[0].kind==='lesson'?'The lesson in this post':'The path in this post'):'In this post'}</h2>
      <p>Open any of these to print it and start learning together.</p>
      <div className={styles.attachedGrid}>{after.map(item=><div key={`${item.kind}:${item.id}`}>{card(item.kind,item.id)}</div>)}</div></section>}
    {more.length>0&&<section className={styles.more} aria-labelledby="more-posts"><div className={styles.moreHead}><h2 id="more-posts">{home?'Older posts':'More from the blog'}</h2><Link className="text-link" href={BLOG_ARCHIVE}>See all posts <ArrowRight size={15} aria-hidden="true"/></Link></div>
      <div className={styles.grid}>{more.map(item=><BlogCard key={item.id} post={item} headingLevel={3}/>)}</div></section>}
  </article>;
}
