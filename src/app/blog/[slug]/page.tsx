import {cache} from 'react';
import type {Metadata} from 'next';
import {notFound,permanentRedirect} from 'next/navigation';
import {blogImageSrc,blogPath,parseBlogSlug} from '@/features/blog/document';
import {slugify} from '@/features/catalogue/filters';
import {blogExcerpt,latestPosts,readPost} from '@/server/blog/service';
import {currentParent} from '@/server/auth/session';
import {getPool} from '@/server/db/client';
import {BlogArticle} from '@/components/blog/blog-article';
import styles from '@/components/blog/blog.module.css';

export const dynamic='force-dynamic';
type Params=Promise<{slug:string}>;
// Staff also see drafts here, as a preview; everyone else sees published posts only.
const load=cache(async(slug:string)=>{
  const parsed=parseBlogSlug(slug);if(!parsed)return null;
  const viewer=await currentParent(),staff=viewer?.role==='admin'||viewer?.role==='moderator';
  const post=await readPost(getPool(),viewer?.id??null,parsed.id);
  return post?{parsed,post,staff,signedIn:!!viewer}:null;
});

export async function generateMetadata({params}:{params:Params}):Promise<Metadata>{
  const found=await load((await params).slug);
  if(!found)return {title:'Post not found'};
  const {post}=found,description=post.summary||blogExcerpt(post.body);
  return {title:post.title,description,alternates:{canonical:blogPath(post.title,post.id)},robots:post.status==='published'?undefined:{index:false,follow:false},
    openGraph:{type:'article',title:post.title,description,publishedTime:post.publishedAt??undefined,authors:post.authorName?[post.authorName]:undefined,images:post.coverAssetId?[{url:blogImageSrc(post.id,post.coverAssetId),alt:''}]:undefined}};
}

export default async function BlogPostPage({params}:{params:Params}){
  const slug=(await params).slug,found=await load(slug);
  if(!found)notFound();
  const {post,parsed,staff,signedIn}=found;
  if(parsed.titleSlug!==slugify(post.title).replace(/^lesson$/,'post'))permanentRedirect(blogPath(post.title,post.id));
  const more=await latestPosts(getPool(),3,post.id);
  return <div className={`container ${styles.postPage}`}><BlogArticle post={post} staff={staff} signedIn={signedIn} more={more}/></div>;
}
