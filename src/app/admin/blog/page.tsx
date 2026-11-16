import Link from 'next/link';
import {ExternalLink,Feather,Paperclip,PenLine,Plus} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {adminPosts} from '@/server/blog/service';
import {getPool} from '@/server/db/client';
import {blogDate,blogPath} from '@/features/blog/document';
import {BlogCover,CategoryPill} from '@/components/blog/blog-card';
import styles from '@/components/blog/blog-admin.module.css';

export const metadata={title:'Blog posts',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
type Search=Promise<Record<string,string|string[]|undefined>>;
const tabs=[['all','All'],['draft','Drafts'],['published','Published']] as const;

// Staff see every post here, drafts first, and start new ones.
export default async function AdminBlogPage({searchParams}:{searchParams:Search}){
  const actor=await requireReviewer(),posts=await adminPosts(getPool(),actor.id),show=(await searchParams).show;
  const state=show==='draft'||show==='published'?show:'all',list=state==='all'?posts:posts.filter(post=>post.status===state);
  const counts={all:posts.length,draft:posts.filter(post=>post.status==='draft').length,published:posts.filter(post=>post.status==='published').length};
  return <div className="container studio-page">
    <header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>Blog posts</h1><p>Tell families about new lessons, paths and features. Drafts stay private to moderators and administrators until you publish them.</p></div>
      <Link className="button button-primary" href="/admin/blog/new"><Plus size={18} aria-hidden="true"/>Write a post</Link></header>
    <nav className={styles.tabs} aria-label="Show posts">{tabs.map(([key,label])=><Link key={key} href={key==='all'?'/admin/blog':`/admin/blog?show=${key}`} aria-current={state===key?'page':undefined}>{label}<span>{counts[key]}</span></Link>)}</nav>
    {list.length?<ul className={styles.list}>{list.map(post=><li key={post.id} className={styles.row}>
      <BlogCover post={post} className={styles.thumb}/>
      <div className={styles.rowBody}>
        <div className={styles.rowTop}><span className={styles.status} data-status={post.status}>{post.status==='published'?'Published':'Draft'}</span><CategoryPill category={post.category}/></div>
        <h2><Link href={`/admin/blog/${post.id}`}>{post.title}</Link></h2>
        <p className={styles.rowMeta}>{post.status==='published'&&post.publishedAt?`Published ${blogDate(post.publishedAt)}`:`Last saved ${blogDate(post.updatedAt)}`}{post.updatedBy&&<> · by {post.updatedBy}</>}
          {post.items>0&&<> · <Paperclip size={13} aria-hidden="true"/> {post.items} {post.items===1?'card':'cards'}</>}</p>
      </div>
      <div className={styles.rowActions}><Link className="button button-secondary" href={`/admin/blog/${post.id}`}><PenLine size={16} aria-hidden="true"/>Edit</Link>
        <Link className="text-link" href={blogPath(post.title,post.id)}>{post.status==='published'?'View':'Preview'} <ExternalLink size={13} aria-hidden="true"/></Link></div>
    </li>)}</ul>
    :<div className={styles.emptyList}><Feather size={40} aria-hidden="true"/><h2>{state==='all'?'No posts yet':state==='draft'?'No drafts':'Nothing published yet'}</h2><p>Write the first post: a welcome, a new lesson or a new feature.</p><Link className="button button-primary" href="/admin/blog/new"><Plus size={18} aria-hidden="true"/>Write a post</Link></div>}
  </div>;
}
