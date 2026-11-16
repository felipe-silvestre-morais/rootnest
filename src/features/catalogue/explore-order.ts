// How Explore orders lessons and paths when nobody is searching (4 November 2026). Each step takes at
// most `perStep` items, so one busy day cannot push everything else down:
// 1. new from Entrello, 2. popular this week, 3. new parents' favourites, 4. like what you saved, 5. the rest.
export const exploreOrder={newDays:7,hotDays:3,hotMin:3,communityDays:30,perStep:4};
export type CardTag='new'|'hot';

const daysAgo=(days:number,now:number)=>now-days*86_400_000;
export type OrderFacts={isNew:boolean;activity:number;communityPick:boolean;similarity:number;rating:number|null;publishedAt:number;id:string};
// Only the cards that steps 1 and 2 lift to the top carry a tag; at launch every lesson is new, and a tag on each would say nothing.
export const stepTag=(step:number|null|undefined):CardTag|null=>step===1?'new':step===2?'hot':null;
export function isRecent(publishedAt:Date|string|null|undefined,days:number,now=Date.now()){return publishedAt!=null&&new Date(publishedAt).getTime()>=daysAgo(days,now);}

// "All" on Explore: lessons and paths in one list, still in the Explore order. Steps 1–4 take turns between their lessons
// and their paths, each in its own order; the rest is ordered by rating, then newest, as each list is on its own.
// A search keeps the best-matching lessons first, with a path after every three lessons.
// Without a search, a path brings at most one of its lessons along: its other lessons move to the end, so a new path
// does not fill the top of the list with itself and all its lessons.
type Mixable={step?:number|null;ratingAverage:number|null;ratings:number;publishedAt:string|null};
type MixLesson=Mixable&{lessonId:string};
type MixPath=Mixable&{items:{lessonId:string}[]};
export type Mixed<L,P>={kind:'lesson';item:L}|{kind:'path';item:P};
export function mixForExplore<L extends MixLesson,P extends MixPath>(lessons:L[],paths:P[],searching:boolean,ratingsNeeded:number):Mixed<L,P>[]{
  const lesson=(item:L):Mixed<L,P>=>({kind:'lesson',item}),path=(item:P):Mixed<L,P>=>({kind:'path',item});
  const turns=(a:Mixed<L,P>[],b:Mixed<L,P>[],every:number)=>{const out:Mixed<L,P>[]=[];let i=0,j=0;while(i<a.length||j<b.length){for(let n=0;n<every&&i<a.length;n++)out.push(a[i++]);if(j<b.length)out.push(b[j++]);if(i>=a.length)while(j<b.length)out.push(b[j++]);}return out;};
  if(searching)return turns(lessons.map(lesson),paths.map(path),3);
  const stepOf=(item:Mixable)=>item.step&&item.step<5?item.step:5,out:Mixed<L,P>[]=[];
  for(let step=1;step<5;step++)out.push(...turns(lessons.filter(item=>stepOf(item)===step).map(lesson),paths.filter(item=>stepOf(item)===step).map(path),1));
  const rating=(item:Mixable)=>item.ratings>=ratingsNeeded&&item.ratingAverage!=null?item.ratingAverage:-1,time=(item:Mixable)=>item.publishedAt?new Date(item.publishedAt).getTime():0;
  const rest=[...lessons.filter(item=>stepOf(item)===5).map(lesson),...paths.filter(item=>stepOf(item)===5).map(path)];
  // A stable sort keeps each list's own order between equals.
  return onePerPath([...out,...rest.sort((a,b)=>rating(b.item)-rating(a.item)||time(b.item)-time(a.item))],paths);
}
function onePerPath<L extends MixLesson,P extends MixPath>(mixed:Mixed<L,P>[],paths:P[]):Mixed<L,P>[]{
  const pathsOf=new Map<string,number[]>();
  paths.forEach((path,index)=>{for(const {lessonId} of path.items)pathsOf.set(lessonId,[...pathsOf.get(lessonId)??[],index]);});
  const shown=new Set<number>(),keep:Mixed<L,P>[]=[],later:Mixed<L,P>[]=[];
  for(const entry of mixed){
    const owners=entry.kind==='lesson'?pathsOf.get(entry.item.lessonId)??[]:[];
    if(owners.some(index=>shown.has(index))){later.push(entry);continue;}
    owners.forEach(index=>shown.add(index));keep.push(entry);
  }
  return [...keep,...later];
}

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
