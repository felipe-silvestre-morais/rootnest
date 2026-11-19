import type {MetadataRoute} from 'next';
import {siteOrigin} from '@/config/site';
import {getPool} from '@/server/db/client';
import {sitemapEntries} from '@/server/catalogue/service';
import {blogSitemap} from '@/server/blog/service';
import {lessonPath} from '@/features/catalogue/filters';
import {blogPath} from '@/features/blog/document';
import {pathHref} from '@/components/paths/path-card';
export const dynamic='force-dynamic';
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
  const origin=siteOrigin(),[entries,posts]=await Promise.all([sitemapEntries(getPool()),blogSitemap(getPool())]);
  return [
    ...['/','/explore','/explore?view=paths','/pricing','/blog','/blog/all','/about','/help','/privacy','/copyright'].map(path=>({url:`${origin}${path}`,changeFrequency:'weekly' as const,priority:path==='/'?1:path==='/explore'?0.9:0.6})),
    ...entries.lessons.map(item=>({url:`${origin}${lessonPath(item.title,item.id)}`,lastModified:item.updated,changeFrequency:'monthly' as const,priority:0.8})),
    ...entries.paths.map(item=>({url:`${origin}${pathHref(item.title,item.id)}`,lastModified:item.updated,changeFrequency:'monthly' as const,priority:0.7})),
    ...posts.map(item=>({url:`${origin}${blogPath(item.title,item.id)}`,lastModified:item.updated,changeFrequency:'monthly' as const,priority:0.6}))
  ];
}
