import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowLeft,ArrowRight,Newspaper} from 'lucide-react';
import {BLOG_ARCHIVE,blogCategories,isBlogCategory} from '@/features/blog/document';
import {publishedPosts} from '@/server/blog/service';
import {getPool} from '@/server/db/client';
import {BlogCard,categoryIcons} from '@/components/blog/blog-card';
import styles from '@/components/blog/blog.module.css';

export const dynamic='force-dynamic';
const description='Every post on the Entrello blog: new lessons and learning paths, new features, and ideas for teaching your children at home.';
export const metadata:Metadata={title:'All blog posts',description,alternates:{canonical:BLOG_ARCHIVE},openGraph:{title:'All posts on the Entrello blog',description,type:'website'}};

type Search=Promise<Record<string,string|string[]|undefined>>;
const one=(value:string|string[]|undefined)=>Array.isArray(value)?value[0]:value;
const href=(category:string|null,page=1)=>{const query=new URLSearchParams();if(category)query.set('category',category);if(page>1)query.set('page',String(page));const text=query.toString();return text?`${BLOG_ARCHIVE}?${text}`:BLOG_ARCHIVE;};

// Every published post, newest first, by kind and in pages. The blog home shows the newest one in full.
export default async function BlogArchivePage({searchParams}:{searchParams:Search}){
  const params=await searchParams,raw=one(params.category),category=isBlogCategory(raw)?raw:null,page=Math.max(1,Math.min(500,Number.parseInt(one(params.page)??'1',10)||1));
  const {posts,pages,total}=await publishedPosts(getPool(),{category,page});
  return <div className={`container ${styles.page}`}>
    <Link className={styles.back} href="/blog"><ArrowLeft size={16} aria-hidden="true"/>The latest post</Link>
    <header className={styles.archiveHead}><h1>All posts</h1><p>{total} {total===1?'post':'posts'}{category?` in ${blogCategories[category].toLowerCase()}`:''}, newest first.</p></header>
    <nav className={styles.filters} aria-label="Kinds of post">
      <Link className={styles.filter} href={BLOG_ARCHIVE} aria-current={!category?'page':undefined}>All posts</Link>
      {Object.entries(blogCategories).map(([key,label])=>{const Icon=categoryIcons[key as keyof typeof blogCategories];return <Link key={key} className={styles.filter} href={href(key)} aria-current={category===key?'page':undefined}><Icon size={16} aria-hidden="true"/>{label}</Link>;})}
    </nav>
    {posts.length?<>
      <div className={styles.grid}>{posts.map(post=><BlogCard key={post.id} post={post}/>)}</div>
      {pages>1&&<nav className={styles.pager} aria-label="More posts">
        {page>1?<Link className="button button-secondary" href={href(category,page-1)}><ArrowLeft size={16} aria-hidden="true"/>Newer posts</Link>:<span/>}
        <span>Page {page} of {pages}</span>
        {page<pages?<Link className="button button-secondary" href={href(category,page+1)}>Older posts<ArrowRight size={16} aria-hidden="true"/></Link>:<span/>}
      </nav>}
    </>:<div className={styles.empty}><Newspaper size={44} aria-hidden="true"/><h2>{category?`No ${blogCategories[category].toLowerCase()} posts yet`:'The first post is on its way'}</h2>
      <p>{category?'Try another kind of post, or see them all.':'Check back soon for news about new lessons and features.'}</p>
      <Link className="button button-secondary" href={category?BLOG_ARCHIVE:'/explore'}>{category?'See all posts':'Explore the lessons'}</Link></div>}
  </div>;
}
