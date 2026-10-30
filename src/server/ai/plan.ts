import type {GenerationInput} from '@/features/ai/input';
import type {LessonDocument} from '@/features/authoring/document';
import type {PlanOutput,PlannedPage} from './prompts';

export type Plan={lesson:Omit<LessonDocument,'pages'>;pages:PlannedPage[];factChecks:PlanOutput['factChecks'];concerns:string[]};
export class PlanError extends Error {}

const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,max):'';
const list=(value:unknown,maxItems:number,max=600)=>Array.isArray(value)?value.map(item=>clean(item,max)).filter(Boolean).slice(0,maxItems):[];

// Model output is untrusted: trim it to the Spec 07 lesson limits and the request's ages and page count.
export function normalisePlan(output:PlanOutput,input:GenerationInput):Plan{
  const lesson=output.lesson,title=clean(lesson?.title,180);
  if(!title) throw new PlanError('The plan had no lesson title.');
  const objectives=list(lesson.objectives,8);
  if(!objectives.length) throw new PlanError('The plan had no learning goals.');
  const pages=(Array.isArray(output.pages)?output.pages:[]).slice(0,input.pageCount).map(page=>({
    purpose:clean(page.purpose,400),orientation:page.orientation==='landscape'?'landscape' as const:'portrait' as const,
    alt:clean(page.altText,300),text:list(page.textOnPage,20,200),prompt:clean(page.imagePrompt,3000)
  }));
  if(pages.length!==input.pageCount||pages.some(page=>!page.prompt||!page.alt)) throw new PlanError(`The plan needs ${input.pageCount} complete page${input.pageCount>1?'s':''}.`);
  const clamp=(age:unknown,fallback:number)=>Number.isInteger(age)?Math.min(input.ageMax,Math.max(input.ageMin,Number(age))):fallback;
  const ageMin=clamp(lesson.ageMin,input.ageMin),ageMax=Math.max(ageMin,clamp(lesson.ageMax,input.ageMax));
  return {
    lesson:{title,description:clean(lesson.summary,1200),topicId:input.topicId,ageMin,ageMax,
      difficulty:['introductory','developing','challenging'].includes(lesson.difficulty)?lesson.difficulty:'introductory',
      // The lesson type follows the admin's chosen activity style; time is the model's estimate, clamped.
      minutes:Number.isInteger(lesson.estimatedMinutes)?Math.min(120,Math.max(5,lesson.estimatedMinutes)):15,activityType:input.activityStyle,
      objectives,prerequisites:list(lesson.prerequisites,8),tags:[],parentGuidance:clean(lesson.parentGuidance,4000),answers:list(lesson.answers,12)},
    pages,factChecks:(Array.isArray(output.factChecks)?output.factChecks:[]).slice(0,20).map(item=>({claim:clean(item.claim,400),confidence:['high','medium','low'].includes(item.confidence)?item.confidence:'low',note:clean(item.note,400)})),
    concerns:list(output.safety?.concerns,10,400)
  };
}
// Everything a parent or child would read, for moderation.
export function planText(plan:Plan){
  return [plan.lesson.title,plan.lesson.description,...plan.lesson.objectives,...plan.lesson.prerequisites,plan.lesson.parentGuidance,...plan.lesson.answers,...plan.pages.flatMap(page=>[page.purpose,page.alt,...page.text,page.prompt])].join('\n');
}
