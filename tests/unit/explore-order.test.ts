import {describe,expect,it} from 'vitest';
import {exploreOrder,orderForExplore,stepTag,type OrderFacts} from '@/features/catalogue/explore-order';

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
});
