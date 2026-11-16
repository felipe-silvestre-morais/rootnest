import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowRight,Feather,Newspaper} from 'lucide-react';
import {BLOG_ARCHIVE} from '@/features/blog/document';
import {latestPosts,readPost} from '@/server/blog/service';
import {currentParent} from '@/server/auth/session';
import {getPool} from '@/server/db/client';
import {BlogArticle} from '@/components/blog/blog-article';
import styles from '@/components/blog/blog.module.css';

export const dynamic='force-dynamic';
const description='News from Rootnest: new lessons and learning paths, new features, and ideas for teaching your children at home.';
export const metadata:Metadata={title:'Blog',description,alternates:{canonical:'/blog'},openGraph:{title:'The Rootnest blog',description,type:'website'}};

// The blog home: the newest post in full, the three before it, then a short note about the blog.
export default async function BlogPage(){
  const pool=getPool(),[newest,...older]=await latestPosts(pool,4),viewer=await currentParent();
  const staff=viewer?.role==='admin'||viewer?.role==='moderator',post=newest?await readPost(pool,viewer?.id??null,newest.id):null;
  const about=<aside className={styles.about} aria-labelledby="about-blog">
    <span className={styles.aboutIcon} aria-hidden="true"><Feather size={22}/></span>
    <div><h2 id="about-blog">News from the nest</h2><p>New lessons and learning paths, new things you can do on Rootnest, and ideas for learning together at home.</p></div>
    <Link className="button button-secondary" href={BLOG_ARCHIVE}>All posts<ArrowRight size={16} aria-hidden="true"/></Link>
  </aside>;
  return <div className={`container ${styles.page}`}>
    {post?<BlogArticle post={post} staff={staff} signedIn={!!viewer} more={older} home/>
      :<div className={styles.empty}><Newspaper size={44} aria-hidden="true"/><h1>The first post is on its way</h1><p>Check back soon for news about new lessons and features.</p>
        <Link className="button button-secondary" href="/explore">Explore the lessons</Link></div>}
    {post&&about}
  </div>;
}
