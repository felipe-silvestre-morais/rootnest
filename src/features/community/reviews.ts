import {ContentError,uuidPattern} from '@/features/authoring/document';

export type ResourceKind='lesson'|'path';
export const starLabels=['','Not for us','Needs work','Good','Very good','We loved it'] as const;
// Mirrors content_report.category (migration 0019).
export const resourceReportCategories={factual:'A factual mistake',age:'Not suitable for the age shown',inappropriate:'Inappropriate content',safety:'A safety concern',rights:'A rights or copyright concern',print:'A printing or download problem',other:'Something else'} as const;
export const reviewReportCategories={abusive:'Unkind or abusive',personal:'Shares personal information',spam:'Spam or advertising',other:'Something else'} as const;
export type ReportTarget=ResourceKind|'review';
export const reviewLimits={comment:1000,details:2000,note:1000};

function record(value:unknown){return (value&&typeof value==='object'&&!Array.isArray(value)?value:{}) as Record<string,unknown>;}
const clean=(value:unknown)=>typeof value==='string'?value.replace(/\r\n/g,'\n').trim():'';
const controls=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
export function resourceKind(value:unknown):ResourceKind{if(value!=='lesson'&&value!=='path')throw new ContentError('Choose a lesson or learning path.');return value;}
export function resourceId(value:unknown){if(typeof value!=='string'||!uuidPattern.test(value))throw new ContentError('This item could not be found.',404);return value;}

export function validateReview(input:unknown){
  const v=record(input),rating=typeof v.rating==='number'?v.rating:NaN,comment=clean(v.comment??'');
  if(!Number.isInteger(rating)||rating<1||rating>5)throw new ContentError('Choose from one to five stars.');
  if(comment.length>reviewLimits.comment||controls.test(comment))throw new ContentError(`Keep your comment under ${reviewLimits.comment.toLocaleString('en-GB')} characters.`);
  return {kind:resourceKind(v.kind),id:resourceId(v.id),revisionId:resourceId(v.revisionId),rating,comment};
}
export function validateReport(input:unknown){
  const v=record(input),target=v.target,details=clean(v.details??''),category=String(v.category??'');
  if(target!=='lesson'&&target!=='path'&&target!=='review')throw new ContentError('Choose what you are reporting.');
  const categories:Record<string,string>=target==='review'?reviewReportCategories:resourceReportCategories;
  if(!(category in categories))throw new ContentError('Choose what kind of problem this is.');
  if(details.length>reviewLimits.details||controls.test(details))throw new ContentError(`Keep the details under ${reviewLimits.details.toLocaleString('en-GB')} characters.`);
  if(category==='other'&&details.length<5)throw new ContentError('Tell us a little about the problem.');
  return {target:target as ReportTarget,id:resourceId(v.id),revisionId:target==='review'?null:resourceId(v.revisionId),category,details};
}
export function moderationNote(value:unknown,required:boolean){
  const note=clean(value);
  if(required&&note.length<5)throw new ContentError('Add a short note about the decision.');
  if(note.length>reviewLimits.note||controls.test(note))throw new ContentError(`Keep the note under ${reviewLimits.note.toLocaleString('en-GB')} characters.`);
  return note;
}
// "4.6" for summaries; "No ratings yet" belongs to the caller.
export function formatAverage(average:number){return average.toLocaleString('en-GB',{minimumFractionDigits:1,maximumFractionDigits:1});}
export function ratingsLabel(total:number){return `${total.toLocaleString('en-GB')} ${total===1?'rating':'ratings'}`;}
// A parents' favourite: rated 4.7 or more by at least three parents.
export const favouriteRating={average:4.7,ratings:3};
export function isFavourite(average:number|null|undefined,total:number|null|undefined){return average!=null&&(total??0)>=favouriteRating.ratings&&average>=favouriteRating.average;}
