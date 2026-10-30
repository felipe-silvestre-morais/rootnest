import {ContentError} from '@/features/authoring/document';

// Mirrors checklist_complete() in migration 0013; every item is required to approve.
export const checklistItems=[
  {key:'facts',label:'Facts and numbers are correct',help:'Checked against the recorded sources; nothing invented.'},
  {key:'ageFit',label:'Suits every age in the range',help:'Ages 3–5 rely on play and talk rather than independent reading.'},
  {key:'content',label:'Page text, labels, counts and diagrams are right',help:'Spelling, exact wording, object counts, maps and shapes.'},
  {key:'safety',label:'Safe, inclusive and free of real people, brands or logos',help:'Activities are safe with a parent nearby.'},
  {key:'rights',label:'Rights and licences confirmed for every page',help:'Each page image has a source, rights statement and licence we can rely on.'},
  {key:'print',label:'Prints well on A4, including in black and white',help:'Checked on the watermarked preview and print check.'},
  {key:'guidance',label:'Parent guidance and answers are complete and match the pages',help:'Every exercise has an answer or discussion note.'},
  {key:'accessibility',label:'Page descriptions are accurate',help:'Someone who cannot see the page understands it.'}
] as const;
export const aiChecklistItem={key:'aiChecked',label:'AI output checked line by line',help:'Every AI-written word, number and picture was read by a person.'} as const;
export type ChecklistKey=(typeof checklistItems)[number]['key']|'aiChecked';
export type Checklist=Partial<Record<ChecklistKey|'noSourcesNeeded',boolean>>;
export const withdrawalCategories={safety:'Safety',legal:'Legal or rights',factual:'Factual error',quality:'Quality',other:'Other'} as const;
export type WithdrawalCategory=keyof typeof withdrawalCategories;

export function reasonText(value:unknown,required=true){
  const reason=typeof value==='string'?value.trim():'';
  if(required&&reason.length<5) throw new ContentError('Explain the decision in a sentence or two.');
  if(reason.length>2000) throw new ContentError('Keep the reason under 2,000 characters.');
  return reason;
}
export function validateChecklist(value:unknown,ai:boolean,hasSources:boolean):Checklist{
  const input=(value&&typeof value==='object'&&!Array.isArray(value)?value:{}) as Record<string,unknown>;
  const required=[...checklistItems.map(item=>item.key),...(ai?[aiChecklistItem.key]:[])];
  const missing=required.filter(key=>input[key]!==true);
  if(missing.length) throw new ContentError(`Confirm every checklist item before approving (${missing.length} left).`);
  if(!hasSources&&input.noSourcesNeeded!==true) throw new ContentError('Record a source, or confirm the lesson makes no factual claims that need one.');
  return Object.fromEntries([...required,'noSourcesNeeded'].map(key=>[key,input[key]===true]));
}
export function validateSource(value:unknown){
  const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
  const title=typeof v.title==='string'?v.title.trim():'',url=typeof v.url==='string'?v.url.trim():'',note=typeof v.note==='string'?v.note.trim():'';
  if(!title||title.length>200) throw new ContentError('Name the source (up to 200 characters).');
  if(url&&!/^https:\/\/\S{3,500}$/.test(url)) throw new ContentError('Use a full https:// link, or leave the link empty.');
  if(note.length>600) throw new ContentError('Keep the source note under 600 characters.');
  return {title,url,note};
}
