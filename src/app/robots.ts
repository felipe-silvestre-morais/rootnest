import type {MetadataRoute} from 'next';
import {searchIndexing,siteOrigin} from '@/config/site';
export const dynamic='force-dynamic';
// Private areas are never crawled; nothing is crawled until launch opts in (SEARCH_INDEXING).
export default function robots():MetadataRoute.Robots{
  if(!searchIndexing())return {rules:{userAgent:'*',disallow:'/'}};
  return {rules:{userAgent:'*',allow:['/','/api/lessons/'],disallow:['/admin','/account','/library','/lesson-revisions','/path-revisions','/api/','/sign-in','/sign-up','/forgot-password','/reset-password','/verify-email','/goodbye']},sitemap:`${siteOrigin()}/sitemap.xml`};
}
