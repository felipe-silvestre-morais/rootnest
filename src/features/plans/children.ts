import {ContentError,uuidPattern} from '@/features/authoring/document';

// Spec 17: the only child data Rootnest stores. Mirrors child_profile (migration 0022).
export const childColours={blue:'Sky blue',peach:'Peach',sun:'Sunshine',lavender:'Lavender',mint:'Mint'} as const;
export type ChildColour=keyof typeof childColours;
export const childLimit=8,planLimit=10,entryLimit=100;
export type ChildInput={nickname:string;age:number;colour:ChildColour};
export type PlanKind='lesson'|'path';

function record(value:unknown){return (value&&typeof value==='object'&&!Array.isArray(value)?value:{}) as Record<string,unknown>;}
const controls=/[\u0000-\u001f\u007f]/;
export function validateChild(input:unknown):ChildInput{
  const v=record(input),nickname=typeof v.nickname==='string'?v.nickname.trim().replace(/\s+/g,' '):'';
  if(!nickname||nickname.length>40||controls.test(nickname))throw new ContentError('Use a nickname of up to 40 characters.');
  if(/[@]|https?:|www\.|\d{5,}/i.test(nickname))throw new ContentError('Use a simple nickname, without contact details or numbers.');
  if(!Number.isInteger(v.age)||Number(v.age)<3||Number(v.age)>13)throw new ContentError('Choose an age from 3 to 13.');
  const colour=v.colour??'blue';if(typeof colour!=='string'||!(colour in childColours))throw new ContentError('Choose a card colour.');
  return {nickname,age:Number(v.age),colour:colour as ChildColour};
}
export function validatePlanTitle(value:unknown){const title=typeof value==='string'?value.trim().replace(/\s+/g,' '):'';if(!title||title.length>80||controls.test(title))throw new ContentError('Use a plan name of up to 80 characters.');return title;}
export function planKind(value:unknown):PlanKind{if(value!=='lesson'&&value!=='path')throw new ContentError('Choose a lesson or learning path.');return value;}
export function planId(value:unknown){if(typeof value!=='string'||!uuidPattern.test(value))throw new ContentError('This item could not be found.',404);return value;}
export const defaultPlanTitle=(nickname:string)=>`${nickname}’s plan`.slice(0,80);
export const possessive=(nickname:string)=>`${nickname}’s`;
