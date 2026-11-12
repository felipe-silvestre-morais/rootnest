import {describe,expect,it,vi} from 'vitest';
import type {Pool} from 'pg';
import {sharedCache} from '@/server/cache/shared';
import {countFunnel,flushFunnel} from '@/server/beta/funnel';

function clock(){let time=0;return {now:()=>time,advance:(ms:number)=>{time+=ms;}};}
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));

describe('shared cache',()=>{
  it('loads once for visitors arriving together and serves the result while fresh',async()=>{
    const time=clock(),cache=sharedCache<number>({freshMs:1000,staleMs:1000,maxEntries:10,now:time.now});
    const load=vi.fn(async()=>42);
    expect(await Promise.all([cache.get('a',load),cache.get('a',load),cache.get('a',load)])).toEqual([42,42,42]);
    time.advance(999);expect(await cache.get('a',load)).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('serves the old result while a new one loads, then the new one',async()=>{
    const time=clock(),cache=sharedCache<number>({freshMs:1000,staleMs:1000,maxEntries:10,now:time.now});
    let value=1;const load=vi.fn(async()=>value);
    await cache.get('a',load);value=2;time.advance(1500);
    expect(await cache.get('a',load)).toBe(1);await settle();
    expect(await cache.get('a',load)).toBe(2);expect(load).toHaveBeenCalledTimes(2);
  });
  it('waits for a new result once the old one is too old',async()=>{
    const time=clock(),cache=sharedCache<number>({freshMs:1000,staleMs:1000,maxEntries:10,now:time.now});
    let value=1;const load=async()=>value;
    await cache.get('a',load);value=2;time.advance(2500);
    expect(await cache.get('a',load)).toBe(2);
  });
  it('keeps no failed load, and keeps the old result when a refresh fails',async()=>{
    const time=clock(),cache=sharedCache<number>({freshMs:1000,staleMs:5000,maxEntries:10,now:time.now});
    await expect(cache.get('a',async()=>{throw new Error('down');})).rejects.toThrow('down');
    expect(cache.size).toBe(0);
    await cache.get('a',async()=>1);time.advance(1500);
    expect(await cache.get('a',async()=>{throw new Error('down');})).toBe(1);await settle();
    expect(await cache.get('a',async()=>3)).toBe(1);
  });
  it('drops the oldest entries past its size',async()=>{
    const cache=sharedCache<string>({freshMs:1000,staleMs:0,maxEntries:2});
    for(const key of ['a','b','c'])await cache.get(key,async()=>key);
    expect(cache.size).toBe(2);
    const load=vi.fn(async()=>'again');expect(await cache.get('a',load)).toBe('again');
  });
});

describe('batched funnel totals',()=>{
  it('adds visits together in one call per event',async()=>{
    const queries:unknown[][]=[];
    const client={query:vi.fn(async(sql:string,values?:unknown[])=>{if(sql.includes('record_funnel_event'))queries.push(values??[]);return {rows:[]};}),release:vi.fn()};
    const pool={connect:async()=>client} as unknown as Pool;
    countFunnel(pool,'explore_view');countFunnel(pool,'explore_view');countFunnel(pool,'lesson_view');
    countFunnel(pool,'explore_view',new Headers({dnt:'1'}));
    await flushFunnel();
    expect(queries).toEqual([['explore_view',2],['lesson_view',1]]);
    await flushFunnel();expect(queries).toHaveLength(2);
  });
});
