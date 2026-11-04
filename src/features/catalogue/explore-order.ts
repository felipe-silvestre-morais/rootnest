// How Explore orders lessons and paths when nobody is searching (4 November 2026). Each step takes at
// most `perStep` items, so one busy day cannot push everything else down:
// 1. new from Rootnest, 2. popular this week, 3. new parents' favourites, 4. like what you saved, 5. the rest.
export const exploreOrder={newDays:7,hotDays:3,hotMin:3,communityDays:30,perStep:4};
export type CardTag='new'|'hot';

const daysAgo=(days:number,now:number)=>now-days*86_400_000;
export type OrderFacts={isNew:boolean;activity:number;communityPick:boolean;similarity:number;rating:number|null;publishedAt:number;id:string};
// Only the cards that steps 1 and 2 lift to the top carry a tag; at launch every lesson is new, and a tag on each would say nothing.
export const stepTag=(step:number|null|undefined):CardTag|null=>step===1?'new':step===2?'hot':null;
export function isRecent(publishedAt:Date|string|null|undefined,days:number,now=Date.now()){return publishedAt!=null&&new Date(publishedAt).getTime()>=daysAgo(days,now);}

// The same steps as the lesson query in the catalogue service, for lists already in memory (paths).
export function orderForExplore<T>(items:T[],facts:(item:T)=>OrderFacts):{item:T;step:number}[]{
  const known=items.map(item=>({item,f:facts(item)})),picked=new Set<string>(),first:{item:T;step:number}[]=[];
  const newest=(a:OrderFacts,b:OrderFacts)=>b.publishedAt-a.publishedAt||a.id.localeCompare(b.id);
  const steps:[(f:OrderFacts)=>boolean,(a:OrderFacts,b:OrderFacts)=>number][]=[
    [f=>f.isNew,newest],
    [f=>f.activity>=exploreOrder.hotMin,(a,b)=>b.activity-a.activity||newest(a,b)],
    [f=>f.communityPick,(a,b)=>(b.rating??0)-(a.rating??0)||newest(a,b)],
    [f=>f.similarity>0,(a,b)=>b.similarity-a.similarity||newest(a,b)],
  ];
  steps.forEach(([fits,order],index)=>{
    for(const entry of known.filter(e=>!picked.has(e.f.id)&&fits(e.f)).sort((a,b)=>order(a.f,b.f)).slice(0,exploreOrder.perStep)){picked.add(entry.f.id);first.push({item:entry.item,step:index+1});}
  });
  const rest=known.filter(e=>!picked.has(e.f.id)).sort((a,b)=>(b.f.rating??-1)-(a.f.rating??-1)||newest(a.f,b.f));
  return [...first,...rest.map(e=>({item:e.item,step:5}))];
}
