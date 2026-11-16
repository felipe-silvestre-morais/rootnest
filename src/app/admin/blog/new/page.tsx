import {requireReviewer} from '@/server/authoring/http';
import {readAiConfig} from '@/config/ai';
import {blogAiState} from '@/server/blog/ai';
import {emptyBlogDocument} from '@/features/blog/document';
import {BlogEditor} from '@/components/blog/blog-editor';

export const metadata={title:'Write a blog post',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function NewBlogPostPage(){
  const actor=await requireReviewer();
  return <div className="container studio-page"><BlogEditor ai={blogAiState(readAiConfig())} initial={{id:null,authorName:actor.name?.trim()||null,status:'draft',publishedAt:null,editVersion:0,savedImages:[],document:emptyBlogDocument,labels:[]}}/></div>;
}
