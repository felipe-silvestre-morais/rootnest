import {Star} from 'lucide-react';
import {formatAverage,ratingsLabel} from '@/features/community/reviews';

// Decorative stars; the accessible text is always written out.
export function Stars({value,size=18}:{value:number;size?:number}){
  return <span className="stars" aria-hidden="true">{[1,2,3,4,5].map(n=><Star key={n} size={size} className={value>=n-0.25?'star-on':value>=n-0.75?'star-half':'star-off'}/>)}</span>;
}
export function RatingBadge({average,total}:{average:number|null;total:number}){
  if(!total||average==null)return null;
  return <span className="rating-badge"><Star size={14} aria-hidden="true" className="star-on"/><span aria-hidden="true">{formatAverage(average)} ({total})</span><span className="sr-only">Rated {formatAverage(average)} out of 5 from {ratingsLabel(total)}</span></span>;
}
