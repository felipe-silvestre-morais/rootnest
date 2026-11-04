// The review page's lists (4 November 2026). Everything lives in the address, so Back works and a view can be shared.
export const reviewViews=['waiting','published','private','withdrawn','decisions'] as const;
export type ReviewView=typeof reviewViews[number];
export const reviewMakers=['team','ai','parent'] as const;
// Decisions only; submitting and taking a lesson back are the author's steps.
export const decisionActions=['approved','published','changes_requested','rejected','unpublished','withdrawn','reinstated'] as const;
export const reviewPageSize=20,reviewPanelSize=10;
export type ReviewQuery={view:ReviewView;q:string;subject:string|null;age:number|null;made:typeof reviewMakers[number]|null;sort:'oldest'|'newest';action:typeof decisionActions[number]|null;mine:boolean;page:number};

// Anything unexpected in the address falls back to the default rather than failing.
export function reviewQuery(input:Record<string,string|string[]|undefined>):ReviewQuery{
  const one=(key:string)=>{const value=input[key];return (Array.isArray(value)?value[0]:value)?.trim()??'';};
  const pick=<T extends string>(value:string,allowed:readonly T[])=>(allowed as readonly string[]).includes(value)?value as T:null;
  const view=pick(one('view'),reviewViews)??'waiting',age=Number(one('age')),page=Number(one('page'));
  // The waiting queue is fairest oldest first; decided lessons are most useful newest first.
  const sort=pick(one('sort'),['oldest','newest'] as const)??(view==='waiting'?'oldest':'newest');
  return {view,q:one('q').slice(0,100),subject:/^[\w-]{1,64}$/.test(one('subject'))?one('subject'):null,age:Number.isInteger(age)&&age>=3&&age<=13?age:null,
    made:pick(one('made'),reviewMakers),sort,action:pick(one('action'),decisionActions),mine:one('by')==='me',page:Number.isInteger(page)&&page>=1&&page<=10000?page:1};
}
// The address for a query with some changes; defaults are left out so links stay short.
export function reviewHref(query:ReviewQuery,changes:Partial<Record<'view'|'q'|'subject'|'age'|'made'|'sort'|'action'|'by'|'page',string|null>>={}){
  const view=(changes.view!==undefined?changes.view:query.view)??'waiting',rest={...changes};
  delete rest.view;
  const params=new URLSearchParams(),next:Record<string,string|null>={view:view==='waiting'?null:view,q:query.q,subject:query.subject,age:query.age?String(query.age):null,made:query.made,
    sort:view===query.view?query.sort:null,action:query.action,by:query.mine?'me':null,page:null,...rest};
  // The default order for the list being opened needs no mention.
  if(next.sort===(view==='waiting'?'oldest':'newest'))next.sort=null;
  for(const [key,value] of Object.entries(next))if(value)params.set(key,value);
  return params.size?`/admin/review?${params}`:'/admin/review';
}
export const filtered=(query:ReviewQuery)=>!!(query.q||query.subject||query.age||query.made||query.action||query.mine);
