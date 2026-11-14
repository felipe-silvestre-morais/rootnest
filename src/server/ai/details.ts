import {activityStyles,lengthGuide,uploadLengthGuide,type ActivityStyle,type GenerationInput,type UploadGenerationInput} from '@/features/ai/input';
import {narrationLimit,normalizeTag,tagLimit,tagPattern,type LessonDocument} from '@/features/authoring/document';
import {pagesFor,type DetailsOutput,type UploadOutput} from './prompts';

export type Details={lesson:Omit<LessonDocument,'pages'>;alts:string[];factChecks:DetailsOutput['factChecks'];concerns:string[];notes:string[]};
export class DetailsError extends Error {name='DetailsError';}

const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,max):'';
const list=(value:unknown,maxItems:number,max=600)=>Array.isArray(value)?value.map(item=>clean(item,max)).filter(Boolean).slice(0,maxItems):[];
export const words=(text:string)=>text.split(/\s+/).filter(Boolean).length;

// Kept even when outside the guide: the editor sees a note instead of losing the text.
export function lengthNotes(lesson:Pick<Details['lesson'],'title'|'description'|'objectives'|'prerequisites'|'tags'|'parentGuidance'|'answers'|'narration'>,alts:string[],g:typeof lengthGuide|typeof uploadLengthGuide=lengthGuide){
  const notes:string[]=[];
  const one=(label:string,text:string,[min,max]:readonly [number,number])=>{const n=words(text);if(n<min||n>max)notes.push(`${label} is ${n} words (aim for ${min}–${max}).`);};
  const many=(label:string,items:string[],rule:{items:readonly [number,number];words:readonly [number,number]})=>{
    if(items.length<rule.items[0]||items.length>rule.items[1])notes.push(`${label}: ${items.length} (aim for ${rule.items[0]}–${rule.items[1]}).`);
    items.forEach((item,index)=>one(`${label} ${index+1}`,item,rule.words));};
  one('Title',lesson.title,g.title.words);one('Summary',lesson.description,g.summary.words);
  many('Learning goal',lesson.objectives,g.objectives);many('What to know first',lesson.prerequisites,g.prerequisites);many('Tag',lesson.tags,g.tags);
  alts.forEach((alt,index)=>one(`Page ${index+1} description`,alt,g.pages.words));
  one('Parent guidance',lesson.parentGuidance,g.parentGuidance.words);many('Answer',lesson.answers,g.answers);
  // Audio tags are not spoken, so they do not count.
  if(lesson.narration!==undefined)one('Read-aloud script',lesson.narration.replace(/\[[^\]]*\]/g,' '),g.narration.words);
  return notes;
}

// Model output is untrusted: trim it to the Spec 07 lesson limits. The creator's choices always win.
export function normaliseDetails(output:DetailsOutput,input:GenerationInput,guide:typeof lengthGuide|typeof uploadLengthGuide=lengthGuide):Details{
  const title=clean(output?.title,180);
  if(!title) throw new DetailsError('The lesson details had no title.');
  const objectives=list(output.objectives,8);
  if(!objectives.length) throw new DetailsError('The lesson details had no learning goals.');
  const alts=Array.from({length:pagesFor(input)},(_,index)=>clean(output.pages?.[index]?.description,600)||`Page ${index+1} of “${title}”.`);
  const lesson={title,description:clean(output.summary,1200),topicId:input.topicId,ageMin:input.ageMin,ageMax:input.ageMax,difficulty:input.difficulty??'introductory' as const,
    minutes:Number.isInteger(output.estimatedMinutes)?Math.min(120,Math.max(5,output.estimatedMinutes)):15,activityType:input.activityStyle,
    objectives,prerequisites:list(output.prerequisites,8),tags:[...new Set(list(output.tags,tagLimit*2,60).map(normalizeTag))].filter(tag=>tagPattern.test(tag)).slice(0,tagLimit),
    parentGuidance:clean(output.parentGuidance,4000),answers:list(output.answers,12),narration:clean(output.narration,narrationLimit)};
  return {lesson,alts,
    factChecks:(Array.isArray(output.factChecks)?output.factChecks:[]).slice(0,20).map(item=>({claim:clean(item.claim,400),confidence:['high','medium','low'].includes(item.confidence)?item.confidence:'low',note:clean(item.note,400)})),
    concerns:list(output.safety?.concerns,10,400),notes:lengthNotes(lesson,alts,guide)};
}
// Pages uploaded by an editor: the model also files the lesson. Its choices are checked against what exists; a topic it
// names that the subject lacks becomes newTopic, and the draft's editor can change any of it.
export type UploadSubject={id:string;name:string;topics:{id:string;title:string}[]};
export function normaliseUpload(output:UploadOutput,input:UploadGenerationInput,subjects:UploadSubject[]):{details:Details;subjectId:string;newTopic:string|null}{
  const place=output?.placement;
  const subject=subjects.find(item=>item.id===place?.subjectId)??subjects.find(item=>item.name.toLowerCase()===clean(place?.subjectId,80).toLowerCase());
  if(!subject) throw new DetailsError('The lesson details did not choose one of the subjects.');
  const named=clean(place?.topic,80),topic=subject.topics.find(item=>item.title.toLowerCase()===named.toLowerCase())??(named?null:subject.topics[0]);
  if(!topic&&!named) throw new DetailsError('The lesson details did not choose a topic.');
  const age=(value:unknown,fallback:number)=>Number.isInteger(value)?Math.min(13,Math.max(3,Number(value))):fallback;
  const ageMin=age(place?.ageMin,3),ageMax=Math.max(ageMin,age(place?.ageMax,13));
  const difficulty=(['introductory','developing','challenging'] as const).find(item=>item===place?.difficulty)??'introductory';
  const activityStyle=(place?.lessonType in activityStyles?place.lessonType:'explain-practise') as ActivityStyle;
  const details=normaliseDetails(output,{topicId:topic?.id??'',ageMin,ageMax,pageCount:input.assetIds.length as 1|2,difficulty,activityStyle,goal:input.goal,notes:''},uploadLengthGuide);
  return {details,subjectId:subject.id,newTopic:topic?null:named};
}
// Everything a parent or child would read, for moderation.
export function detailsText(details:Details){
  const l=details.lesson;
  return [l.title,l.description,...l.objectives,...l.prerequisites,...l.tags,l.parentGuidance,...l.answers,l.narration??'',...details.alts].join('\n');
}
