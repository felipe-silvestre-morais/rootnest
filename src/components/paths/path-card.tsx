/* eslint-disable @next/next/no-img-element -- Watermarked previews and covers are served by authorised routes. */
import type {ReactNode} from 'react';
import Link from 'next/link';
import {PremiumBadge} from '../premium/premium-badge';
import {ArrowRight,Flag,Route} from 'lucide-react';
import type {PathView} from '@/server/paths/service';
import {slugify} from '@/features/catalogue/filters';
import {isFavourite} from '@/features/community/reviews';
import {pathCoverSrc} from '@/features/paths/cover';
import {CardLabel,CardRibbons,SubjectChip} from '../lesson-card';
export const pathHref=(title:string,id:string)=>`/paths/${slugify(title)}-${id}`;
export {pathCoverSrc};
const maxStops=8;
// A winding dotted route with one stop per lesson (up to eight; the last shows the lesson count) ending at a flag.
function JourneyRoute({count}:{count:number}){
  const n=Math.max(1,Math.min(count,maxStops)),step=236/Math.max(1,n-1),stops=Array.from({length:n},(_,i)=>({x:n===1?140:16+i*step,y:i%2?20:38}));
  const points=[...stops,{x:284,y:28}],d=points.map((p,i)=>{if(!i)return `M${p.x} ${p.y}`;const q=points[i-1],mid=(q.x+p.x)/2;return `C${mid} ${q.y} ${mid} ${p.y} ${p.x} ${p.y}`;}).join(' ');
  return <svg className="journey-route" viewBox="0 0 300 56" aria-hidden="true"><path d={d}/>
    {stops.map((p,i)=><g key={i}><circle cx={p.x} cy={p.y} r={9}/><text x={p.x} y={p.y+3.5}>{i===n-1?count:i+1}</text></g>)}
    <circle className="journey-goal" cx={284} cy={28} r={11}/><Flag x={277} y={21} width={14} height={14}/></svg>;
}
// A path reads as a journey, not as one more lesson: a dark card, the size of a lesson card, whose picture (the cover, or its
// first pages fanned out) ends in a dotted route with one stop per lesson.
export function PathCard({path,href,ribbon,children}:{path:PathView;href?:string;ribbon?:string;children?:ReactNode}){
  const favourite=isFavourite(path.ratingAverage,path.ratings),pages=path.items.slice(0,3),count=`${path.items.length} ${path.items.length===1?'lesson':'lessons'}`;
  return <article className={`path-card journey-card ${path.byParent?'is-community':'is-entrello'}${favourite?' is-favourite':''}${path.coverAssetId?' has-cover':''}`}>
    <div className={`journey-card-art ${path.coverAssetId?'is-cover':'is-stack'}`} aria-hidden="true"><CardRibbons community={path.byParent} communityLabel={ribbon??`Shared by ${path.creator?.name??'a parent'}`}/>
      {path.coverAssetId?<img className="path-cover-image" src={pathCoverSrc(path.revisionId,path.coverAssetId)} alt="" loading="lazy" decoding="async" width={640} height={427}/>:
        <div className={`path-stack-pages has-${pages.length}`}>{pages.map((item,index)=><img key={item.revisionId} className={`path-stack-page page-${index+1}`} src={`/api/lessons/${item.revisionId}/preview?page=1&size=card`} alt="" loading="lazy" decoding="async" width={794} height={1123}/>)}</div>}
      <JourneyRoute count={path.items.length}/></div>
    <div className="journey-card-body">
      <p className="journey-card-kind"><Route size={16} aria-hidden="true"/>Learning path<span>{count}</span>{path.premium&&<PremiumBadge/>}</p>
      <h2><Link href={href??pathHref(path.title,path.pathId)}><span><span className="sr-only">Learning path: </span>{path.title}</span><ArrowRight size={20} aria-hidden="true"/></Link></h2>
      <p className="journey-card-summary">{path.description||path.goal}</p>
      <div className="journey-card-foot"><SubjectChip name={path.subject} icon={path.subjectIcon}/><span>Ages {path.ageMin}–{path.ageMax}</span></div>
      {children}</div><CardLabel tag={path.tag} favourite={favourite}/></article>;
}
