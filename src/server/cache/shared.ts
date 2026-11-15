// A short-lived cache, kept in this server process, for results that look the same to every visitor (Explore for
// someone with no saves, the subject tiles). Thousands of visitors then cost the database about one query per
// choice of filters every `freshMs`, instead of one per visit.
// - Visitors arriving together while a result loads share that one load.
// - Once fresh time passes, the old result is still served while a new one loads, up to `staleMs`.
// - Failed loads are not kept. The oldest entries are dropped past `maxEntries`.
// Each server process keeps its own copy, so nothing extra has to run. Never put private or per-account data here,
// and never change a returned value: every visitor gets the same object.
import {counter} from '../observability/metrics';

const requests=counter('rootnest.cache.requests','{request}','Shared cache lookups by cache and result (hit, stale, miss).');
type Entry<T>={value?:T;loadedAt:number;pending?:Promise<T>};
export type SharedCache<T>={get(key:string,load:()=>Promise<T>):Promise<T>;clear():void;readonly size:number};

export function sharedCache<T>({freshMs,staleMs,maxEntries,now=Date.now,name='shared'}:{freshMs:number;staleMs:number;maxEntries:number;now?:()=>number;name?:string}):SharedCache<T>{
  const entries=new Map<string,Entry<T>>();
  function refresh(key:string,load:()=>Promise<T>,entry:Entry<T>|undefined){
    const next:Entry<T>=entry??{loadedAt:0};
    const pending=load().then(value=>{
      // A clear() while loading started a new map entry or none; keep this result only if it is still wanted.
      if(entries.get(key)===next){next.value=value;next.loadedAt=now();next.pending=undefined;}
      return value;
    },error=>{if(entries.get(key)===next){next.pending=undefined;if(next.value===undefined)entries.delete(key);}throw error;});
    next.pending=pending;
    entries.delete(key);entries.set(key,next);
    while(entries.size>maxEntries){const oldest=entries.keys().next().value;if(oldest===undefined)break;entries.delete(oldest);}
    return pending;
  }
  return {
    get(key,load){
      const entry=entries.get(key),age=entry?now()-entry.loadedAt:Infinity;
      if(entry?.value!==undefined&&age<freshMs){requests.add(1,{cache:name,result:'hit'});return Promise.resolve(entry.value);}
      if(entry?.value!==undefined&&age<freshMs+staleMs){
        requests.add(1,{cache:name,result:'stale'});
        if(!entry.pending)refresh(key,load,entry).catch(()=>{});
        return Promise.resolve(entry.value);
      }
      requests.add(1,{cache:name,result:'miss'});
      return entry?.pending??refresh(key,load,entry);
    },
    clear(){entries.clear();},
    get size(){return entries.size;}
  };
}
