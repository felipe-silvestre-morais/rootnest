import {getPool} from '@/server/db/client';
import {latestPosts} from '@/server/blog/service';
import {isNewPost} from '@/features/blog/document';
// For the Blog menu badge: the newest post, only while it is less than a week old.
export async function GET(){
  try{
    const [post]=await latestPosts(getPool(),1);
    return Response.json({post:post&&isNewPost(post.publishedAt)?{id:post.id,publishedAt:post.publishedAt}:null},{headers:{'Cache-Control':'public, max-age=300'}});
  }catch{return Response.json({post:null},{headers:{'Cache-Control':'no-store'}});}
}
