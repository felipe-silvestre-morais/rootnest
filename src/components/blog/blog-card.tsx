/* eslint-disable @next/next/no-img-element -- Blog pictures are served by the blog's authorised image route. */
import Link from 'next/link';
import {ArrowRight,BookOpen,Clock3,Heart,Lightbulb,Newspaper,Sparkles} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {blogCategories,blogDate,blogImageSrc,blogPath,type BlogCategory} from '@/features/blog/document';
import type {BlogSummary} from '@/server/blog/service';
import styles from './blog.module.css';

export const categoryIcons:Record<BlogCategory,LucideIcon>={'news':Newspaper,'new-lessons':BookOpen,'new-features':Sparkles,'tips':Lightbulb};
export function CategoryPill({category}:{category:BlogCategory}){
  const Icon=categoryIcons[category];
  return <span className={styles.pill} data-category={category}><Icon size={14} aria-hidden="true"/>{blogCategories[category]}</span>;
}
// A post's picture, or a drawn stand-in in the colours of its kind when it has no cover.
export function BlogCover({post,size='card',className}:{post:Pick<BlogSummary,'id'|'coverAssetId'|'category'>;size?:'card'|'full';className?:string}){
  const Icon=categoryIcons[post.category];
  return <div className={`${styles.cover} ${className??''}`} data-category={post.category}>{post.coverAssetId?<img src={blogImageSrc(post.id,post.coverAssetId,size)} alt="" loading={size==='card'?'lazy':'eager'} decoding="async" width={1200} height={800}/>
    :<span className={styles.coverArt} aria-hidden="true"><span className={styles.coverBlob}/><span className={styles.coverBlobTwo}/><Icon size={size==='card'?54:84} strokeWidth={1.6}/></span>}</div>;
}
export function BlogMeta({post,showHearts=true}:{post:Pick<BlogSummary,'publishedAt'|'minutes'|'hearts'>;showHearts?:boolean}){
  return <p className={styles.meta}>{post.publishedAt&&<time dateTime={post.publishedAt}>{blogDate(post.publishedAt)}</time>}<span aria-hidden="true">·</span><span><Clock3 size={14} aria-hidden="true"/>{post.minutes} min read</span>
    {showHearts&&post.hearts>0&&<><span aria-hidden="true">·</span><span className={styles.metaHearts}><Heart size={14} aria-hidden="true"/>{post.hearts}<span className="sr-only"> {post.hearts===1?'heart':'hearts'}</span></span></>}</p>;
}
// One post on the blog page. `featured` lays the newest post out wide, with its picture beside the words.
export function BlogCard({post,featured=false,headingLevel=2}:{post:BlogSummary;featured?:boolean;headingLevel?:2|3}){
  const Heading=`h${headingLevel}` as const;
  return <article className={`${styles.card} ${featured?styles.featured:''}`}>
    <BlogCover post={post} size={featured?'full':'card'}/>
    <div className={styles.cardBody}>
      <div className={styles.cardTop}><CategoryPill category={post.category}/>{featured&&<span className={styles.latest}>Latest</span>}</div>
      <Heading className={styles.cardTitle}><Link href={blogPath(post.title,post.id)}>{post.title}</Link></Heading>
      {post.summary&&<p className={styles.cardSummary}>{post.summary}</p>}
      <div className={styles.cardFoot}><BlogMeta post={post}/><span className={styles.readMore} aria-hidden="true">Read<ArrowRight size={16}/></span></div>
    </div>
  </article>;
}
