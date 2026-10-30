import {ContentError,uuidPattern} from '@/features/authoring/document';

export const activityStyles={
  'explain-practise':'Explain, then practise',
  'hands-on':'Hands-on play and talk',
  'puzzle':'Puzzle or challenge',
  'colouring':'Colour, draw and talk',
  'quiz':'Quick quiz'
} as const;
export type ActivityStyle=keyof typeof activityStyles;
export type GenerationInput={topicId:string;ageMin:number;ageMax:number;pageCount:1|2;goal:string;activityStyle:ActivityStyle;notes:string};

// Free text must not carry personal data: the pilot never sends child identity to a provider.
const personal:[RegExp,string][]=[
  [/[^\s@]+@[^\s@]+\.[^\s@]+/,'an email address'],
  [/(?:\+|\b)\d[\d\s().-]{7,}\d\b/,'a phone number'],
  [/\bhttps?:\/\/|\bwww\./i,'a web link']
];
export function personalDataIn(text:string){return personal.filter(([pattern])=>pattern.test(text)).map(([,label])=>label);}

function field(value:unknown,max:number,label:string,min=0){
  if(typeof value!=='string'||value.trim().length<min||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new ContentError(`${label}: use ${min?`${min}–`:'up to '}${max} characters.`);
  return value.trim();
}
export function validateGenerationInput(input:unknown):GenerationInput{
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new ContentError('Check the lesson request and try again.');
  const v=input as Record<string,unknown>;
  if(Object.keys(v).some(key=>!['topicId','ageMin','ageMax','pageCount','goal','activityStyle','notes'].includes(key))) throw new ContentError('Check the lesson request and try again.');
  if(typeof v.topicId!=='string'||!uuidPattern.test(v.topicId)) throw new ContentError('Choose a subject and topic.');
  const ageMin=Number(v.ageMin),ageMax=Number(v.ageMax);
  if(!Number.isInteger(ageMin)||!Number.isInteger(ageMax)||ageMin<3||ageMax>13||ageMin>ageMax) throw new ContentError('Choose an age range between 3 and 13, youngest first.');
  if(v.pageCount!==1&&v.pageCount!==2) throw new ContentError('Choose one or two pages.');
  if(typeof v.activityStyle!=='string'||!(v.activityStyle in activityStyles)) throw new ContentError('Choose an activity style.');
  const goal=field(v.goal,300,'What the child should learn',8),notes=field(v.notes??'',600,'Notes');
  const found=personalDataIn(`${goal}\n${notes}`);
  if(found.length) throw new ContentError(`Remove ${found.join(' and ')} from the request. Never include a child's personal details.`);
  return {topicId:v.topicId,ageMin,ageMax,pageCount:v.pageCount,goal,activityStyle:v.activityStyle as ActivityStyle,notes};
}
