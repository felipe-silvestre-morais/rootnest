/* eslint-disable @next/next/no-img-element -- Watermarked previews are served by the authorised render route. */
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import type {PathView} from '@/server/paths/service';
import {slugify} from '@/features/catalogue/filters';
import {isFavourite} from '@/features/community/reviews';
import {CardRibbons,RootnestSeal,SubjectChip} from '../lesson-card';
import {RatingBadge} from '../community/stars';
export const pathHref=(title:string,id:string)=>`/paths/${slugify(title)}-${id}`;
// The first lessons' pages fan out like a little stack, so a path reads as several lessons.
export function PathCard({path}:{path:PathView}){
  const favourite=isFavourite(path.ratingAverage,path.ratings),pages=path.items.slice(0,3);
  return <article className={`path-card ${path.byParent?'is-community':'is-rootnest'}${favourite?' is-favourite':''}`}>
    <div className="path-card-art path-stack" aria-hidden="true"><CardRibbons favourite={favourite} community={path.byParent} communityLabel={`Shared by ${path.creator?.name??'a parent'}`}/>
      <div className={`path-stack-pages has-${pages.length}`}>{pages.map((item,index)=><img key={item.revisionId} className={`path-stack-page page-${index+1}`} src={`/api/lessons/${item.revisionId}/preview?page=1`} alt="" loading="lazy" decoding="async" width={794} height={1123}/>)}</div>
      <span className="path-stack-count">{path.items.length} {path.items.length===1?'lesson':'lessons'}</span></div>
    <div className="path-card-copy">{!path.byParent&&<RootnestSeal/>}<div className="card-label-row"><SubjectChip name={path.subject} icon={path.subjectIcon}/><span className="card-ages">Ages {path.ageMin}–{path.ageMax}</span><RatingBadge average={path.ratingAverage} total={path.ratings}/></div>
      <h2><Link href={pathHref(path.title,path.pathId)}>{path.title}<ArrowRight size={20} aria-hidden="true"/></Link></h2><p>{path.description||path.goal}</p><div className="lesson-meta">{path.items.length} lessons · About {path.minutes} min in total</div></div></article>;
}
