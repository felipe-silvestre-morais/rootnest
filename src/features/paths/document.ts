import {ContentError,lessonTypes,normalizeTag,tagLimit,tagPattern,uuidPattern,type LessonDocument,type LessonType} from '@/features/authoring/document';
import {defaultLook,orientations,pageLook,pageOneLimit,pageTwoActivities,paperSizes,type PageLook,type PageTwoActivity} from '@/features/ai/input';
export type PathDocument={title:string;description:string;subjectId:string;ageMin:number;ageMax:number;goal:string;prerequisites:string[];tags?:string[];revisionIds:string[];premium?:boolean};
export const emptyPath=(subjectId=''):PathDocument=>({title:'',description:'',subjectId,ageMin:3,ageMax:5,goal:'',prerequisites:[],tags:[],revisionIds:[]});
// Parent paths (Spec 16) may leave the learning goal empty.
// minLessons is 0 when planned lessons (still to be generated) fill the path instead.
export function validatePath(input:unknown,allowIncomplete=false,requireGoal=true,minLessons=1):PathDocument{
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['title','description','subjectId','ageMin','ageMax','goal','prerequisites','tags','revisionIds','premium'].includes(key)))throw new ContentError('Check the path fields.');
  const v=input as Record<string,unknown>;
  if(v.premium!==undefined&&typeof v.premium!=='boolean')throw new ContentError('Choose free or premium.');
  const text=(key:string,max:number,min=0)=>{const value=v[key];if(typeof value!=='string'||value.trim().length<min||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))throw new ContentError(`${key}: use ${min}–${max} characters.`);return value.trim();};
  if(!Number.isInteger(v.ageMin)||!Number.isInteger(v.ageMax)||Number(v.ageMin)<3||Number(v.ageMin)>13||Number(v.ageMax)<3||Number(v.ageMax)>13||!allowIncomplete&&Number(v.ageMin)>Number(v.ageMax))throw new ContentError('Choose an age range from 3 to 13, youngest first.');
  if(typeof v.subjectId!=='string'||!(allowIncomplete&&v.subjectId===''||/^[a-z0-9][a-z0-9-]{0,62}$/.test(v.subjectId)))throw new ContentError('Choose a subject.');
  if(!Array.isArray(v.prerequisites)||v.prerequisites.length>(allowIncomplete?4801:8)||v.prerequisites.some(item=>typeof item!=='string'||!allowIncomplete&&!item.trim()||item.length>(allowIncomplete?4800:600)))throw new ContentError('Use up to eight prerequisites, one per line.');
  if(!Array.isArray(v.revisionIds)||v.revisionIds.length<(allowIncomplete?0:minLessons)||v.revisionIds.length>30||v.revisionIds.some(id=>typeof id!=='string'||!uuidPattern.test(id))||new Set(v.revisionIds).size!==v.revisionIds.length)throw new ContentError('Choose 1–30 different lessons.');
  if(v.tags!==undefined&&(!Array.isArray(v.tags)||v.tags.some(tag=>typeof tag!=='string')))throw new ContentError('Check the tags.');
  const tags=[...new Set(((v.tags??[]) as string[]).map(normalizeTag))];
  if(tags.length>tagLimit)throw new ContentError(`Use up to ${tagLimit} tags.`);
  if(tags.some(tag=>!tagPattern.test(tag)))throw new ContentError('Tags: use 2–40 letters and numbers.');
  return {title:text('title',180,allowIncomplete?0:1),description:text('description',1200),subjectId:v.subjectId,ageMin:Number(v.ageMin),ageMax:Number(v.ageMax),goal:text('goal',1200,allowIncomplete||!requireGoal?0:1),prerequisites:v.prerequisites.map(item=>(item as string).trim()),tags,revisionIds:v.revisionIds as string[],...(v.premium===undefined?{}:{premium:v.premium as boolean})};
}
// A lesson the path still needs: a title, a description and the lesson studio's choices, generated into a real lesson later.
export type PlannedOptions={activityStyle:LessonType;difficulty:LessonDocument['difficulty'];paperSize:typeof paperSizes[number];orientation:typeof orientations[number]}&PageLook;
// Its pages: what page 1 covers, and page 2's activity when there are two.
export type PlannedPages={pageCount:1|2;pageOne:string;pageTwoActivity:PageTwoActivity|null;pageTwoIdea:string};
export type PlannedInput={id?:string;title:string;description:string}&PlannedOptions&PlannedPages;
export const difficulties=['introductory','developing','challenging'] as const;
export const defaultPlannedOptions:PlannedOptions={activityStyle:'explain-practise',difficulty:'introductory',paperSize:'A4',orientation:'portrait',...defaultLook};
// Unknown or missing choices fall back to the defaults, for older clients and for model output.
export function plannedOptions(v:Record<string,unknown>):PlannedOptions{const d=defaultPlannedOptions,pick=<T extends string>(value:unknown,allowed:readonly T[],fallback:T)=>allowed.includes(value as T)?value as T:fallback;
  return {activityStyle:pick(v.activityStyle,Object.keys(lessonTypes) as LessonType[],d.activityStyle),difficulty:pick(v.difficulty,difficulties,d.difficulty),paperSize:pick(v.paperSize,paperSizes,d.paperSize),orientation:pick(v.orientation,orientations,d.orientation),...pageLook(v)};}
// Two pages need an activity (hands-on unless another is chosen) and a lesson type with exercises.
export function plannedDetails(v:Record<string,unknown>):PlannedOptions&PlannedPages{
  const options=plannedOptions(v),two=v.pageCount===2,text=(value:unknown,max:number,label:string)=>{if(value===undefined||value===null)return '';if(typeof value!=='string'||value.length>max)throw new ContentError(`Keep ${label} under ${max.toLocaleString('en-GB')} characters.`);return value.trim();};
  return {...options,...(two&&options.activityStyle==='explain'?{activityStyle:'explain-practise' as const}:{}),pageCount:two?2:1,pageOne:text(v.pageOne,pageOneLimit,'page 1 covers'),
    pageTwoActivity:two?(String(v.pageTwoActivity) in pageTwoActivities?v.pageTwoActivity as PageTwoActivity:'hands-on'):null,pageTwoIdea:two?text(v.pageTwoIdea,600,'the page 2 activity idea'):''};
}
// The More details sent when a planned lesson is generated: only what it teaches. Its number and the path's name are left
// out, so they are never drawn on the page; the earlier lessons are named only so it does not teach them again.
export const plannedPrompt=(p:{title:string;description:string;earlier:string[]})=>`${p.title}\n\n${p.description}${p.earlier.length?`\n\nDo not teach again what other lessons already teach: ${p.earlier.join('; ')}.`:''}`.slice(0,2000);
export function validatePlanned(input:unknown,lessons:number):PlannedInput[]{
  if(input===undefined)return [];
  if(!Array.isArray(input)||input.length+lessons>30)throw new ContentError('Use up to 30 lessons in a path, planned ones included.');
  const planned=input.map(item=>{
    if(!item||typeof item!=='object'||Object.keys(item).some(key=>!['id','title','description','activityStyle','difficulty','paperSize','orientation','pageCount','pageOne','pageTwoActivity','pageTwoIdea','imageStyle','textAmount','sections'].includes(key)))throw new ContentError('Check the planned lessons.');
    const v=item as Record<string,unknown>;
    if(v.id!==undefined&&(typeof v.id!=='string'||!uuidPattern.test(v.id)))throw new ContentError('Check the planned lessons.');
    if(typeof v.title!=='string'||!v.title.trim()||v.title.length>180)throw new ContentError('Give each planned lesson a title of up to 180 characters.');
    if(typeof v.description!=='string'||v.description.length>1200)throw new ContentError('Keep each planned lesson description under 1,200 characters.');
    return {...(v.id?{id:v.id as string}:{}),title:v.title.trim(),description:v.description.trim(),...plannedDetails(v)};
  });
  if(!planned.length&&!lessons)throw new ContentError('Choose 1–30 different lessons.');
  return planned;
}
