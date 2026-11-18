export type LessonPage={assetId:string;alt:string};
// Mirrors lesson_revision.activity_type (migration 0015) and the AI pilot's activity styles.
export const lessonTypes={'explain':'Explain','explain-practise':'Explain and practise','hands-on':'Hands-on play','puzzle':'Puzzle or challenge','colouring':'Colour, draw and talk','quiz':'Quick quiz'} as const;
export type LessonType=keyof typeof lessonTypes;
// The age choices offered first; lessons can still use any range between 3 and 13.
export const agePresets=[{label:'All ages (3–13)',min:3,max:13},{label:'Ages 3–5',min:3,max:5},{label:'Ages 6–9',min:6,max:9},{label:'Ages 10–13',min:10,max:13}] as const;
export const lessonMinutes=[5,10,15,20,25,30,40,45,60,90,120] as const;
export type LessonDocument={title:string;description:string;topicId:string;ageMin:number;ageMax:number;difficulty:'introductory'|'developing'|'challenging';minutes:number;activityType:LessonType;objectives:string[];prerequisites:string[];parentGuidance:string;answers:string[];tags:string[];pages:LessonPage[];narration?:string;premium?:boolean};
export const narrationLimit=5000;
// Tags help parents find lessons: 1–10 are required when a lesson is submitted for review.
export const tagLimit=10;
export const tagPattern=/^[\p{L}\p{N}][\p{L}\p{N} &'’-]{1,39}$/u;
export function normalizeTag(value:string){return value.trim().replace(/^#+/,'').replace(/\s+/g,' ').toLowerCase();}
export class ContentError extends Error {name='ContentError';constructor(message:string,public status=400){super(message);}}
export const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// What a new lesson form starts with.
export function newLesson():LessonDocument {return {...emptyLesson(),ageMin:3,ageMax:13,activityType:'explain'};}
export function emptyLesson(topicId=''):LessonDocument {return {title:'',description:'',topicId,ageMin:3,ageMax:5,difficulty:'introductory',minutes:15,activityType:'explain-practise',objectives:[],prerequisites:[],parentGuidance:'',answers:[],tags:[],pages:[{assetId:'',alt:''}]};}
function object(value:unknown,keys:string[],label:string):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key))) throw new ContentError(`${label}: check the fields and try again.`);
  return value as Record<string,unknown>;
}
function text(value:unknown,max:number,label:string,min=0):string{
  if(typeof value!=='string'||value.trim().length<min||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new ContentError(`${label}: use ${min ? `at least ${min} and `:''}at most ${max} characters.`);
  return value.trim();
}
function list(value:unknown,maxItems:number,label:string,min=0,allowBlank=false):string[]{
  if(!Array.isArray(value)||value.length<min||value.length>(allowBlank?7201:maxItems)) throw new ContentError(`${label}: add ${min}–${maxItems} items.`);
  return value.map(item=>text(item,allowBlank?7200:600,label,allowBlank?0:1));
}
export function validateLesson(input:unknown,allowIncomplete=false):LessonDocument{
  const v=object(input,['title','description','topicId','ageMin','ageMax','difficulty','minutes','activityType','objectives','prerequisites','parentGuidance','answers','tags','pages','narration','premium'],'Lesson');
  if(v.premium!==undefined&&typeof v.premium!=='boolean') throw new ContentError('Choose free or premium.');
  if(typeof v.topicId!=='string'||!(allowIncomplete&&v.topicId===''||uuidPattern.test(v.topicId))) throw new ContentError('Choose a topic.');
  if(!Number.isInteger(v.ageMin)||!Number.isInteger(v.ageMax)||Number(v.ageMin)<3||Number(v.ageMin)>13||Number(v.ageMax)<3||Number(v.ageMax)>13||!allowIncomplete&&Number(v.ageMin)>Number(v.ageMax)) throw new ContentError('Choose an age range between 3 and 13, youngest first.');
  if(!['introductory','developing','challenging'].includes(String(v.difficulty))) throw new ContentError('Choose a difficulty.');
  // Optional for drafts saved before Spec 11; defaults match the database.
  const minutes=v.minutes===undefined?15:Number(v.minutes);
  if(!Number.isInteger(minutes)||minutes<5||minutes>120) throw new ContentError('Choose roughly how long the lesson takes (5–120 minutes).');
  const activityType=v.activityType===undefined?'explain-practise':String(v.activityType);
  if(!(activityType in lessonTypes)) throw new ContentError('Choose a lesson type.');
  if(v.tags!==undefined&&(!Array.isArray(v.tags)||v.tags.some(tag=>typeof tag!=='string'))) throw new ContentError('Check the tags.');
  const tags=[...new Set(((v.tags??[]) as string[]).map(normalizeTag))];
  if(tags.length>tagLimit) throw new ContentError(`Use up to ${tagLimit} tags.`);
  if(tags.some(tag=>!tagPattern.test(tag))) throw new ContentError('Tags: use 2–40 letters and numbers.');
  if(!Array.isArray(v.pages)||v.pages.length<1||v.pages.length>2) throw new ContentError('Use one or two pages.');
  const pages=v.pages.map((input,index):LessonPage=>{
    const page=object(input,['assetId','alt'],`Page ${index+1}`);
    if(typeof page.assetId!=='string'||!(allowIncomplete&&page.assetId===''||uuidPattern.test(page.assetId))) throw new ContentError(`Page ${index+1}: upload or choose a complete page image.`);
    return {assetId:page.assetId,alt:text(page.alt,600,`Page ${index+1} description`)};
  });
  return {tags,title:text(v.title,180,'Lesson title',allowIncomplete?0:1),description:text(v.description,1200,'Summary'),topicId:v.topicId,ageMin:Number(v.ageMin),ageMax:Number(v.ageMax),difficulty:v.difficulty as LessonDocument['difficulty'],minutes,activityType:activityType as LessonType,objectives:list(v.objectives,8,'Learning goals',0,allowIncomplete),prerequisites:list(v.prerequisites,8,'Prerequisites',0,allowIncomplete),parentGuidance:text(v.parentGuidance,4000,'Parent guidance'),answers:list(v.answers,12,'Answers',0,allowIncomplete),pages,...(v.narration===undefined?{}:{narration:text(v.narration,narrationLimit,'Read-aloud script')}),...(v.premium===undefined?{}:{premium:v.premium as boolean})};
}
export function assetIds(doc:LessonDocument){return [...new Set(doc.pages.map(page=>page.assetId).filter(Boolean))];}
