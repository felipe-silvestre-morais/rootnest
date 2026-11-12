import {lessonCounts,pageOneLimit,pathLengthGuide,type PathGenerationInput} from '@/features/ai/input';
import {lessonTypes,normalizeTag,tagLimit,tagPattern} from '@/features/authoring/document';
import {plannedDetails,type PlannedOptions,type PlannedPages} from '@/features/paths/document';
import {words} from './details';
import type {PathOutput} from './prompts';

// The planned path: its details and the lessons still to be generated, in teaching order.
export type Outline={path:{title:string;description:string;goal:string;prerequisites:string[];tags:string[]};lessons:({title:string;description:string}&PlannedOptions&PlannedPages)[];concerns:string[];notes:string[]};
export class OutlineError extends Error {}

const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,max):'';

// Kept even when outside the guide: the editor sees a note instead of losing the text.
export function outlineNotes(outline:Pick<Outline,'path'|'lessons'>,lessonCount?:number){
  const notes:string[]=[],g=pathLengthGuide;
  const one=(label:string,text:string,[min,max]:readonly [number,number])=>{const n=words(text);if(n<min||n>max)notes.push(`${label} is ${n} words (aim for ${min}–${max}).`);};
  one('Path title',outline.path.title,g.title.words);one('Path summary',outline.path.description,g.summary.words);one('Learning goal',outline.path.goal,g.goal.words);
  const before=outline.path.prerequisites??[];
  if(before.length<g.prerequisites.items[0]||before.length>g.prerequisites.items[1])notes.push(`Before you begin: ${before.length} (aim for ${g.prerequisites.items[0]}–${g.prerequisites.items[1]}).`);
  before.forEach((item,index)=>one(`Before you begin ${index+1}`,item,g.prerequisites.words));
  if(outline.path.tags.length<g.tags.items[0]||outline.path.tags.length>g.tags.items[1])notes.push(`Tags: ${outline.path.tags.length} (aim for ${g.tags.items[0]}–${g.tags.items[1]}).`);
  if(lessonCount&&outline.lessons.length!==lessonCount)notes.push(`Lessons: ${outline.lessons.length} (asked for ${lessonCount}).`);
  outline.lessons.forEach((lesson,index)=>{one(`Lesson ${index+1} title`,lesson.title,g.lessonTitle.words);one(`Lesson ${index+1} description`,lesson.description,g.lessonDescription.words);
    const covers=lesson.pageOne?lesson.pageOne.split('\n'):[];if(covers.length<g.pageOne.items[0]||covers.length>g.pageOne.items[1])notes.push(`Lesson ${index+1} page 1 covers ${covers.length} ideas (aim for ${g.pageOne.items[0]}–${g.pageOne.items[1]}).`);
    // A short point is usually a heading with nothing to learn in it; the key words line is short on purpose.
    covers.forEach((point,n)=>{if(!/^key words\b/i.test(point.trim()))one(`Lesson ${index+1} page 1 point ${n+1}`,point,g.pageOne.words);});
    if(lesson.pageCount===2)one(`Lesson ${index+1} page 2 idea`,lesson.pageTwoIdea,g.pageTwoIdea.words);});
  const last=outline.lessons.at(-1);if(outline.lessons.length>1&&last&&last.activityStyle!=='quiz')notes.push(`Last lesson is ${lessonTypes[last.activityStyle]??last.activityStyle}, not a recap quiz.`);
  return notes;
}

// Model output is untrusted: trim it to the path and planned-lesson limits.
export function normaliseOutline(output:PathOutput,input:PathGenerationInput):Outline{
  const title=clean(output?.title,180);
  if(!title) throw new OutlineError('The learning path had no title.');
  const lessons=(Array.isArray(output.lessons)?output.lessons:[]).map(lesson=>({title:clean(lesson?.title,180),description:clean(lesson?.description,1200),...plannedDetails({activityStyle:lesson?.lessonType,difficulty:lesson?.difficulty,paperSize:lesson?.paperSize,orientation:lesson?.orientation,pageCount:lesson?.pages,
    pageOne:(Array.isArray(lesson?.pageOneCovers)?lesson.pageOneCovers:[]).map(item=>clean(item,500).replace(/\s*\n\s*/g,' ')).filter(Boolean).slice(0,9).join('\n').slice(0,pageOneLimit),pageTwoActivity:lesson?.pageTwoActivity,pageTwoIdea:clean(lesson?.pageTwoIdea,600)})})).filter(lesson=>lesson.title).slice(0,lessonCounts[1]);
  if(!lessons.length) throw new OutlineError('The learning path had no lessons.');
  const tags=[...new Set((Array.isArray(output.tags)?output.tags:[]).map(tag=>normalizeTag(clean(tag,60))))].filter(tag=>tagPattern.test(tag)).slice(0,tagLimit);
  const prerequisites=(Array.isArray(output.prerequisites)?output.prerequisites:[]).map(item=>clean(item,600)).filter(Boolean).slice(0,8);
  const path={title,description:clean(output.summary,1200),goal:clean(output.goal,1200),prerequisites,tags};
  return {path,lessons,concerns:(Array.isArray(output.safety?.concerns)?output.safety.concerns:[]).map(item=>clean(item,400)).filter(Boolean).slice(0,10),notes:outlineNotes({path,lessons},input.lessonCount)};
}
// Everything a parent would read, for moderation.
export function outlineText(outline:Outline){
  return [outline.path.title,outline.path.description,outline.path.goal,...(outline.path.prerequisites??[]),...outline.path.tags,...outline.lessons.flatMap(lesson=>[lesson.title,lesson.description,lesson.pageOne,lesson.pageTwoIdea])].join('\n');
}
