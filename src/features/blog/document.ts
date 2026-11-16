import {ContentError,uuidPattern} from '@/features/authoring/document';
import {slugify} from '@/features/catalogue/filters';
import {bodyCards,bodyImages} from './format';

// Mirrors blog_post (migration 0066).
export const blogCategories={'news':'News','new-lessons':'New lessons','new-features':'New features','tips':'Tips for parents'} as const;
export type BlogCategory=keyof typeof blogCategories;
export const isBlogCategory=(value:unknown):value is BlogCategory=>typeof value==='string'&&Object.hasOwn(blogCategories,value);
export const blogLimits={title:140,summary:300,body:40000,items:12} as const;

export type BlogItem={kind:'lesson'|'path';id:string};
export type BlogDocument={title:string;summary:string;body:string;category:BlogCategory;coverAssetId:string|null;items:BlogItem[]};
export const emptyBlogDocument:BlogDocument={title:'',summary:'',body:'',category:'news',coverAssetId:null,items:[]};

// Checks what the editor sends. Drafts may be unfinished; publishing needs a title, a summary and something to read.
export function validateBlogDocument(input:unknown):BlogDocument{
  if(!input||typeof input!=='object'||Array.isArray(input))throw new ContentError('Check the post and try again.');
  const v=input as Record<string,unknown>,text=(key:string)=>typeof v[key]==='string'?(v[key] as string).replace(/\r\n?/g,'\n'):'';
  const title=text('title').trim(),summary=text('summary').trim(),body=text('body').trim();
  if(!title)throw new ContentError('Give the post a title.');
  if(title.length>blogLimits.title)throw new ContentError(`Keep the title under ${blogLimits.title} characters.`);
  if(summary.length>blogLimits.summary)throw new ContentError(`Keep the summary under ${blogLimits.summary} characters.`);
  if(body.length>blogLimits.body)throw new ContentError('This post is too long. Split it into two posts.');
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(title+summary+body))throw new ContentError('Remove the hidden characters pasted into the post.');
  if(!isBlogCategory(v.category))throw new ContentError('Choose what kind of post this is.');
  const cover=v.coverAssetId;
  if(cover!==null&&cover!==undefined&&!(typeof cover==='string'&&uuidPattern.test(cover)))throw new ContentError('Choose the cover picture again.');
  if(!Array.isArray(v.items)||v.items.length>blogLimits.items)throw new ContentError(`Add up to ${blogLimits.items} lessons and paths.`);
  const items=v.items.map(item=>{
    const value=item as Record<string,unknown>|null;
    if(!value||(value.kind!=='lesson'&&value.kind!=='path')||typeof value.id!=='string'||!uuidPattern.test(value.id))throw new ContentError('One of the lessons or paths could not be found. Add it again.');
    return {kind:value.kind,id:value.id.toLowerCase()} as BlogItem;
  });
  if(new Set(items.map(item=>`${item.kind}:${item.id}`)).size!==items.length)throw new ContentError('Each lesson or path can be added once.');
  // A card placed in the text is attached too, so it is checked and kept like the others.
  for(const card of bodyCards(body))if(!items.some(item=>item.kind===card.kind&&item.id===card.id))items.push(card);
  if(items.length>blogLimits.items)throw new ContentError(`Add up to ${blogLimits.items} lessons and paths, counting the cards in the text.`);
  return {title,summary,body,category:v.category,coverAssetId:typeof cover==='string'?cover.toLowerCase():null,items};
}
export function readyToPublish(doc:BlogDocument){
  if(!doc.summary)return 'Add a short summary. It shows on the blog page and when the post is shared.';
  if(!doc.body&&!doc.items.length)return 'Write something, or add a lesson or path, before publishing.';
  return null;
}
// Every picture the post uses: its cover first, then those in the body.
export const blogImages=(doc:Pick<BlogDocument,'body'|'coverAssetId'>)=>[...new Set([...(doc.coverAssetId?[doc.coverAssetId]:[]),...bodyImages(doc.body)])];

// Stable public address: a readable title plus the post's permanent id, as for lessons.
export const blogPath=(title:string,id:string)=>`/blog/${slugify(title).replace(/^lesson$/,'post')}-${id}`;
export function parseBlogSlug(slug:string){
  const id=slug.slice(-36);
  return uuidPattern.test(id)?{id:id.toLowerCase(),titleSlug:slug.slice(0,-37)}:null;
}
export const blogImageSrc=(postId:string,assetId:string,size:'card'|'full'='full')=>`/api/blog/${postId}/images/${assetId}${size==='card'?'?size=card':''}`;
export const blogDate=(value:string|Date)=>new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'});
export const BLOG_ARCHIVE='/blog/all';
// The Blog menu link shows a badge while the newest post is less than a week old and the reader has not opened the blog since.
export const NEW_POST_DAYS=7;
export const isNewPost=(publishedAt:string|null|undefined,now=Date.now())=>!!publishedAt&&now-new Date(publishedAt).getTime()<NEW_POST_DAYS*86_400_000;
