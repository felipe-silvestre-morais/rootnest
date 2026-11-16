import {notFound} from 'next/navigation';
import {requireReviewer} from '@/server/authoring/http';
import {adminPost} from '@/server/blog/service';
import {getPool} from '@/server/db/client';
import {uuidPattern} from '@/features/authoring/document';
import {readAiConfig} from '@/config/ai';
import {blogAiState} from '@/server/blog/ai';
import {BlogEditor} from '@/components/blog/blog-editor';

export const metadata={title:'Edit blog post',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
type Props={params:Promise<{id:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
export default async function EditBlogPostPage({params,searchParams}:Props){
  const actor=await requireReviewer(),id=(await params).id;
  if(!uuidPattern.test(id))notFound();
  const post=await adminPost(getPool(),actor.id,id).catch(error=>{if(error?.status===404)return null;throw error;});
  if(!post)notFound();
  const query=await searchParams,notice=query.published==='1'?'Published. It is on the blog now.':query.saved==='1'?'Draft saved. Only staff can see it.':'';
  return <div className="container studio-page"><BlogEditor key={post.id} initial={post} ai={blogAiState(readAiConfig())} notice={notice}/></div>;
}
