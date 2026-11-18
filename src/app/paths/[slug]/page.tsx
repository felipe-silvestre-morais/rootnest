import {cache} from 'react';
import {headers} from 'next/headers';
import {notFound,permanentRedirect} from 'next/navigation';
import {parseLessonSlug} from '@/features/catalogue/filters';
import {publicPath,relatedPaths} from '@/server/paths/service';
import {communityFor} from '@/server/community/service';
import {track} from '@/server/analytics/track';
import {currentParent} from '@/server/auth/session';
import {pathForViewer} from '@/server/access/viewer';
import {getPool} from '@/server/db/client';
import {PathDetail} from '@/components/paths/path-detail';
import {pathHref} from '@/components/paths/path-card';
import {StructuredData} from '@/components/structured-data';
import {isoMinutes,siteOrigin} from '@/config/site';
export const dynamic='force-dynamic';
// The metadata and the page both need the path; cache() reads it once per request.
const load=cache(async(slug:string)=>{const parsed=parseLessonSlug(slug);return parsed?publicPath(getPool(),parsed.lessonId):null;});
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){
  const path=await load((await params).slug);if(!path)return {title:'Learning path not found'};
  const description=path.description||path.goal;
  return {title:path.title,description,...(path.byParent?{robots:{index:false,follow:true}}:{}),alternates:{canonical:pathHref(path.title,path.pathId)},openGraph:{type:'article',title:path.title,description}};
}
export default async function PathPage({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params,path=await load(slug);if(!path)notFound();
  if(`/paths/${slug}`!==pathHref(path.title,path.pathId))permanentRedirect(pathHref(path.title,path.pathId));
  const viewer=(await currentParent())?.id??null,[community,related,access]=await Promise.all([communityFor(getPool(),null,'path',path.pathId),relatedPaths(getPool(),path),pathForViewer(getPool(),viewer,path)]),request=await headers(),origin=siteOrigin();
  track(getPool(),'path_view',{headers:request,actor:viewer??undefined,dims:{source:path.byParent?'parent':'curated'}});
  return <>
    <StructuredData data={{'@context':'https://schema.org','@type':'LearningResource',name:path.title,description:path.description||path.goal,url:`${origin}${pathHref(path.title,path.pathId)}`,
      keywords:path.tags.join(', '),learningResourceType:'Learning path',inLanguage:'en-GB',isAccessibleForFree:!path.premium,typicalAgeRange:`${path.ageMin}-${path.ageMax}`,timeRequired:isoMinutes(path.minutes),teaches:path.goal,
      hasPart:path.items.map(item=>({'@type':'LearningResource',name:item.title,timeRequired:isoMinutes(item.minutes)})),publisher:{'@type':'Organization',name:'Entrello'},
      ...(community.summary.total&&community.summary.average!=null?{aggregateRating:{'@type':'AggregateRating',ratingValue:community.summary.average,ratingCount:community.summary.total,bestRating:5,worstRating:1}}:{})}}/>
    <PathDetail path={path} community={community} related={related} shared access={access}/>
  </>;
}
