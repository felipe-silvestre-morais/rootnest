import {lessonTypes,normalizeTag,tagPattern,uuidPattern,type LessonType} from '@/features/authoring/document';

export const ages=[3,4,5,6,7,8,9,10,11,12,13] as const;
export const timeBands={short:{label:'Up to 15 min',min:5,max:15},medium:{label:'15–30 min',min:16,max:30},long:{label:'Over 30 min',min:31,max:120}} as const;
export const difficulties={introductory:'A first discovery',developing:'A little practice',challenging:'A bigger stretch'} as const;
export type TimeBand=keyof typeof timeBands;
export type Difficulty=keyof typeof difficulties;
// Who made it: Rootnest's editors, or a parent from the community.
export type MadeBy='rootnest'|'parents';
export const madeBy=(value:unknown):MadeBy|null=>value==='rootnest'||value==='parents'?value:null;
// all: lessons and learning paths together, in the Explore order.
export type ExploreView='lessons'|'all'|'paths';
export type CatalogueFilters={age:number|null;subject:string|null;topic:string|null;time:TimeBand|null;type:LessonType|null;difficulty:Difficulty|null;from:MadeBy|null;tag:string|null;q:string;page:number;view:ExploreView};
export const noFilters:CatalogueFilters={age:null,subject:null,topic:null,time:null,type:null,difficulty:null,from:null,tag:null,q:'',page:1,view:'all'};
// All is the default view. A link with a lesson-only choice (topic, time, type or difficulty) opens Lessons, where those
// choices show, unless it names a view.
const defaultView=(f:Pick<CatalogueFilters,'topic'|'time'|'type'|'difficulty'>):ExploreView=>f.topic||f.time||f.type||f.difficulty?'lessons':'all';
export const PAGE_SIZE=24;

const slugPattern=/^[a-z0-9][a-z0-9-]{0,62}$/;
// URL parameters are untrusted: unknown values fall back to "any" rather than erroring.
export function parseCatalogueFilters(params:Record<string,string|string[]|undefined>):CatalogueFilters{
  const first=(value:string|string[]|undefined)=>(Array.isArray(value)?value[0]:value)??'';
  const age=Number(first(params.age)),subject=first(params.subject).toLowerCase(),topic=first(params.topic).toLowerCase();
  const time=first(params.time),type=first(params.type),difficulty=first(params.difficulty),page=Number(first(params.page));
  const q=first(params.q).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,100);
  const subjectValue=slugPattern.test(subject)?subject:null;
  const lessonOnly={topic:subjectValue&&slugPattern.test(topic)?topic:null,time:time in timeBands?time as TimeBand:null,type:type in lessonTypes?type as LessonType:null,difficulty:difficulty in difficulties?difficulty as Difficulty:null};
  const view=first(params.view);
  return {
    age:(ages as readonly number[]).includes(age)?age:null,subject:subjectValue,...lessonOnly,from:madeBy(first(params.from)),tag:tagPattern.test(normalizeTag(first(params.tag)))?normalizeTag(first(params.tag)):null,
    q,page:Number.isInteger(page)&&page>=1&&page<=20?page:1,view:view==='paths'||view==='all'||view==='lessons'?view:defaultView(lessonOnly)
  };
}
export const hasFilters=(f:CatalogueFilters)=>!!(f.age||f.subject||f.time||f.type||f.difficulty||f.from||f.tag||f.q);
// Links keep every other choice; changing a choice returns to the first page.
export function catalogueHref(filters:CatalogueFilters,changes:Partial<CatalogueFilters>={},anchor='lessons'){
  const next={...filters,page:1,...changes};
  if('subject' in changes&&changes.subject!==filters.subject&&!('topic' in changes)) next.topic=null;
  const params=new URLSearchParams();
  if(next.view!==defaultView(next)) params.set('view',next.view);
  if(next.q) params.set('q',next.q);
  if(next.age) params.set('age',String(next.age));
  if(next.subject) params.set('subject',next.subject);
  if(next.subject&&next.topic) params.set('topic',next.topic);
  if(next.time) params.set('time',next.time);
  if(next.type) params.set('type',next.type);
  if(next.difficulty) params.set('difficulty',next.difficulty);
  if(next.from) params.set('from',next.from);
  if(next.tag) params.set('tag',next.tag);
  if(next.page>1) params.set('page',String(next.page));
  const query=params.toString();
  return `/explore${query?`?${query}`:''}${anchor?`#${anchor}`:''}`;
}

export function slugify(text:string){return text.normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70).replace(/-+$/,'')||'lesson';}
// Stable public address: readable title plus the lesson's permanent id.
export function lessonPath(title:string,lessonId:string){return `/lessons/${slugify(title)}-${lessonId}`;}
export function parseLessonSlug(slug:string){
  const lessonId=slug.slice(-36);
  if(!uuidPattern.test(lessonId)) return null;
  return {lessonId:lessonId.toLowerCase(),titleSlug:slug.slice(0,-37)};
}
