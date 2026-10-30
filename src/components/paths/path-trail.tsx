import type {CSSProperties} from 'react';
import {Flag,Heart,PartyPopper,Rocket,Sparkles,Star} from 'lucide-react';
import type {PathItem} from '@/server/paths/service';
import {LessonCard} from '../lesson-card';
const stops=[Star,Sparkles,Heart,Rocket];
// The road swings to each numbered stone. Cards span two grid rows and interlock, so stone k
// sits on row line k+1: in a viewBox with 100 units per row, that is y=k*100.
function road(steps:number){
  const x=(step:number)=>step%2?18:82,height=(steps+1)*100,end=steps%2?100:0;
  const points=Array.from({length:steps},(_,index)=>({x:x(index+1),y:(index+1)*100}));
  const curve=(from:{x:number;y:number},to:{x:number;y:number})=>`C${from.x} ${(from.y+to.y)/2} ${to.x} ${(from.y+to.y)/2} ${to.x} ${to.y}`;
  const route=[{x:100,y:50},...points,{x:end,y:height-50}];
  return {height,d:`M100 50 ${route.slice(1).map((point,index)=>curve(route[index],point)).join(' ')}`};
}
export function PathTrail({items}:{items:PathItem[]}){
  const trail=road(items.length);
  return <div className="path-trail" style={{'--rows':items.length+1} as CSSProperties}>
    <svg className="trail-road" viewBox={`0 0 100 ${trail.height}`} preserveAspectRatio="none" aria-hidden="true"><path className="trail-road-base" d={trail.d}/><path className="trail-road-line" d={trail.d}/></svg>
    {items.slice(0,-1).map((item,index)=>{const Stop=stops[index%stops.length];return <span key={item.revisionId} className="trail-stop" style={{top:`${(index+1.5)/(items.length+1)*100}%`}} aria-hidden="true"><Stop size={20}/></span>;})}
    <p className="trail-sign trail-start"><Flag size={20} aria-hidden="true"/>Start here!</p>
    <ol>{items.map((item,index)=><li key={item.revisionId} className={index%2?'is-right':'is-left'} style={{'--step':index+1} as CSSProperties}><span className={`trail-stone tone-${index%4}`}><span className="sr-only">Lesson </span>{index+1}</span><LessonCard lesson={item} href={`/lesson-revisions/${item.revisionId}`}/></li>)}</ol>
    <p className={`trail-sign trail-finish ${items.length%2?'is-right':'is-left'}`}><PartyPopper size={20} aria-hidden="true"/>You did it!</p>
  </div>;
}
