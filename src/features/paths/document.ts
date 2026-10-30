import {ContentError,uuidPattern} from '@/features/authoring/document';
export type PathDocument={title:string;description:string;subjectId:string;ageMin:number;ageMax:number;goal:string;prerequisites:string[];revisionIds:string[]};
export const emptyPath=(subjectId=''):PathDocument=>({title:'',description:'',subjectId,ageMin:3,ageMax:5,goal:'',prerequisites:[],revisionIds:[]});
// Parent paths (Spec 16) may leave the learning goal empty.
export function validatePath(input:unknown,allowIncomplete=false,requireGoal=true):PathDocument{
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['title','description','subjectId','ageMin','ageMax','goal','prerequisites','revisionIds'].includes(key)))throw new ContentError('Check the path fields.');
  const v=input as Record<string,unknown>;
  const text=(key:string,max:number,min=0)=>{const value=v[key];if(typeof value!=='string'||value.trim().length<min||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))throw new ContentError(`${key}: use ${min}–${max} characters.`);return value.trim();};
  if(!Number.isInteger(v.ageMin)||!Number.isInteger(v.ageMax)||Number(v.ageMin)<3||Number(v.ageMin)>13||Number(v.ageMax)<3||Number(v.ageMax)>13||!allowIncomplete&&Number(v.ageMin)>Number(v.ageMax))throw new ContentError('Choose an age range from 3 to 13, youngest first.');
  if(typeof v.subjectId!=='string'||!(allowIncomplete&&v.subjectId===''||/^[a-z0-9][a-z0-9-]{0,62}$/.test(v.subjectId)))throw new ContentError('Choose a subject.');
  if(!Array.isArray(v.prerequisites)||v.prerequisites.length>(allowIncomplete?4801:8)||v.prerequisites.some(item=>typeof item!=='string'||!allowIncomplete&&!item.trim()||item.length>(allowIncomplete?4800:600)))throw new ContentError('Use up to eight prerequisites, one per line.');
  if(!Array.isArray(v.revisionIds)||v.revisionIds.length<(allowIncomplete?0:1)||v.revisionIds.length>30||v.revisionIds.some(id=>typeof id!=='string'||!uuidPattern.test(id))||new Set(v.revisionIds).size!==v.revisionIds.length)throw new ContentError('Choose 1–30 different lessons.');
  return {title:text('title',180,allowIncomplete?0:1),description:text('description',1200),subjectId:v.subjectId,ageMin:Number(v.ageMin),ageMax:Number(v.ageMax),goal:text('goal',1200,allowIncomplete||!requireGoal?0:1),prerequisites:v.prerequisites.map(item=>(item as string).trim()),revisionIds:v.revisionIds as string[]};
}
