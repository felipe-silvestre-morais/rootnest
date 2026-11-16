import {ContentError} from '@/features/authoring/document';

// Subject names: what parents suggest and administrators create. Mirrors subject_suggestion (migration 0031).
const controls=/[\u0000-\u001f\u007f]/;
export function subjectName(value:unknown,label='subject name'){
  const name=typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
  if(name.length<2||name.length>60||!/^[\p{L}\p{N}][\p{L}\p{N} &'’,.()-]*$/u.test(name))throw new ContentError(`Use 2–60 letters, numbers and spaces for the ${label}.`);
  return name;
}
export function shortNote(value:unknown,max=500){
  const note=typeof value==='string'?value.trim():'';
  if(note.length>max||controls.test(note.replace(/[\n\r\t]/g,' ')))throw new ContentError(`Keep the note under ${max} characters.`);
  return note;
}
export type SuggestionStatus='open'|'added'|'declined';
export const suggestionLabels:Record<SuggestionStatus,string>={open:'Waiting for a decision',added:'Added to Entrello',declined:'Not added for now'};
