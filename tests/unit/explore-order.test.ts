import {describe,expect,it} from 'vitest';
import {exploreOrder,mixForExplore,orderForExplore,stepTag,type OrderFacts} from '@/features/catalogue/explore-order';

const day=86_400_000,now=Date.now();
const item=(id:string,facts:Partial<OrderFacts>={}):OrderFacts=>({id,isNew:false,activity:0,communityPick:false,similarity:0,rating:null,publishedAt:now-30*day,...facts});
const order=(items:OrderFacts[])=>orderForExplore(items,f=>f).map(({item,step})=>`${item.id}:${step}`);

describe('Explore order',()=>{
  it('puts new, popular, parents’ favourites and similar lessons first, then the rest by rating and date',()=>{
    expect(order([
      item('old'),item('rated',{rating:4.5}),item('similar',{similarity:3}),item('favourite',{communityPick:true,rating:4.9}),
      item('popular',{activity:exploreOrder.hotMin}),item('quiet',{activity:exploreOrder.hotMin-1,publishedAt:now-day}),item('new',{isNew:true,activity:9}),
    ])).toEqual(['new:1','popular:2','favourite:3','similar:4','rated:5','quiet:5','old:5']);
  });
  it('takes at most a few items per step, and the overflow falls to the next step that fits',()=>{
    const fresh=Array.from({length:exploreOrder.perStep+2},(_,i)=>item(`new${i}`,{isNew:true,publishedAt:now-i*day,activity:i===exploreOrder.perStep?5:0}));
    const result=order(fresh);
    expect(result.slice(0,exploreOrder.perStep)).toEqual(fresh.slice(0,exploreOrder.perStep).map(f=>`${f.id}:1`));
    expect(result[exploreOrder.perStep]).toBe(`new${exploreOrder.perStep}:2`);
    expect(result.at(-1)).toBe(`new${exploreOrder.perStep+1}:5`);
  });
  it('tags only the cards lifted by the first two steps',()=>{
    expect([1,2,3,4,5,null].map(stepTag)).toEqual(['new','hot',null,null,null,null]);
  });
  it('mixes lessons and paths for All: each step takes turns, the rest goes by rating then date, and a search lists paths between lessons',()=>{
    const card=(id:string,step:number|null,rating:number|null=null,days=30,ratings=rating===null?0:5)=>({id,lessonId:id,items:[],step,ratingAverage:rating,ratings,publishedAt:new Date(now-days*day).toISOString()});
    const lessons=[card('L-new',1),card('L-new2',1),card('L-hot',2),card('L-rated',5,4.8),card('L-rest',null,null,2)],paths=[card('P-new',1),card('P-rated',5,4.9),card('P-few',5,5,1,1)];
    const ids=(searching:boolean)=>mixForExplore(lessons,paths,searching,3).map(entry=>`${entry.kind[0]}:${entry.item.id}`);
    expect(ids(false)).toEqual(['l:L-new','p:P-new','l:L-new2','l:L-hot','p:P-rated','l:L-rated','p:P-few','l:L-rest']);
    expect(ids(true)).toEqual(['l:L-new','l:L-new2','l:L-hot','p:P-new','l:L-rated','l:L-rest','p:P-rated','p:P-few']);
  });
  it('lets a path bring only one of its lessons along in All, moving its other lessons to the end',()=>{
    const card=(id:string,step:number|null,lessons:string[]=[])=>({id,lessonId:id,items:lessons.map(lessonId=>({lessonId})),step,ratingAverage:null,ratings:0,publishedAt:new Date(now-day).toISOString()});
    const lessons=[card('L1',1),card('L2',1),card('L3',1),card('L4',1),card('L-other',2)],paths=[card('P-new',1,['L1','L2','L3','L4'])];
    const ids=(searching:boolean)=>mixForExplore(lessons,paths,searching,3).map(entry=>`${entry.kind[0]}:${entry.item.id}`);
    expect(ids(false)).toEqual(['l:L1','p:P-new','l:L-other','l:L2','l:L3','l:L4']);
    expect(ids(true)).toEqual(['l:L1','l:L2','l:L3','p:P-new','l:L4','l:L-other']);
  });
});
