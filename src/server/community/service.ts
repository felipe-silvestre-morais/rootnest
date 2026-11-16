import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {moderationNote,resourceId,resourceKind,validateReport,validateReview,type ResourceKind} from '@/features/community/reviews';
import {withContentActor} from '../db/content-context';
import {assertReviewer} from '../editorial/service';

export type RatingSummary={average:number|null;total:number;stars:number[]};
export type PublicReview={id:string;rating:number;comment:string;updatedAt:string;mine:boolean};
export type MyReview={id:string;rating:number;comment:string;state:'visible'|'held'|'hidden';moderationNote:string;revisionId:string};
export type Community={summary:RatingSummary;reviews:PublicReview[];comments:number;mine:MyReview|null};
const column=(kind:ResourceKind)=>resourceKind(kind)==='lesson'?'lesson_id':'path_id';
const code=(error:unknown)=>typeof error==='object'&&error&&'code' in error?String(error.code):'';
const summaryOf=(row:{average:string|null;total:number;stars:number[]}|undefined):RatingSummary=>({average:row?.average==null?null:Number(row.average),total:row?.total??0,stars:row?.stars??[0,0,0,0,0]});

export async function ratingSummary(client:PoolClient,kind:ResourceKind,id:string){return summaryOf((await client.query('SELECT * FROM rating_summary($1,$2)',[kind,id])).rows[0]);}
// Ratings for a resource page. The actor decides what is readable (saved, retired content needs it).
export async function communityFor(pool:Pool,actor:string|null,kind:ResourceKind,id:string):Promise<Community>{
  const target=column(kind);
  return withContentActor(pool,actor,async client=>{
    const summary=await ratingSummary(client,kind,id);
    const rows=(await client.query(`SELECT id,rating,comment,updated_at,user_id=coalesce(app_actor(),'') AS mine,count(*) OVER()::int AS comments FROM resource_review
      WHERE ${target}=$1 AND state='visible' AND comment<>'' ORDER BY updated_at DESC,id LIMIT 20`,[id])).rows;
    const own=actor?(await client.query(`SELECT id,rating,comment,state,moderation_note,revision_id FROM resource_review WHERE ${target}=$1 AND user_id=$2`,[id,actor])).rows[0]:undefined;
    return {summary,comments:rows[0]?.comments??0,reviews:rows.map(row=>({id:row.id,rating:row.rating,comment:row.comment,updatedAt:new Date(row.updated_at).toISOString(),mine:row.mine})),
      mine:own?{id:own.id,rating:own.rating,comment:own.comment,state:own.state,moderationNote:own.moderation_note,revisionId:own.revision_id}:null};
  });
}
export async function saveReview(pool:Pool,actor:string,input:unknown){
  const review=validateReview(input),target=column(review.kind);
  try{
    return await withContentActor(pool,actor,async client=>{
      const row=(await client.query(`INSERT INTO resource_review(user_id,${target},revision_id,rating,comment) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(user_id,${target}) WHERE ${target} IS NOT NULL DO UPDATE SET revision_id=EXCLUDED.revision_id,rating=EXCLUDED.rating,comment=EXCLUDED.comment RETURNING id,state`,[actor,review.id,review.revisionId,review.rating,review.comment])).rows[0];
      return {id:row.id as string,state:row.state as MyReview['state'],summary:await ratingSummary(client,review.kind,review.id)};
    });
  }catch(error){
    if(error instanceof Error&&error.message==='entrello:self-rating')throw new ContentError(`You can't rate a ${review.kind==='lesson'?'lesson':'path'} you made. Parents' ratings stay independent.`,403);
    if(code(error)==='23514')throw new ContentError('Only published lessons and paths you can open can be rated.',404);
    throw error;
  }
}
export async function removeReview(pool:Pool,actor:string,kind:unknown,id:unknown){
  const k=resourceKind(kind),target=column(k),resource=resourceId(id);
  return withContentActor(pool,actor,async client=>{await client.query(`DELETE FROM resource_review WHERE user_id=$1 AND ${target}=$2`,[actor,resource]);return {summary:await ratingSummary(client,k,resource)};});
}
export async function reportContent(pool:Pool,actor:string,input:unknown){
  const report=validateReport(input);
  const columns=report.target==='lesson'?['lesson_id','lesson_revision_id']:report.target==='path'?['path_id','path_revision_id']:['review_id'];
  const values=report.target==='review'?[report.id]:[report.id,report.revisionId];
  try{
    return await withContentActor(pool,actor,async client=>(await client.query(`INSERT INTO content_report(reporter_id,category,details,${columns.join(',')}) VALUES($1,$2,$3,${values.map((_,index)=>`$${index+4}`).join(',')}) RETURNING id`,[actor,report.category,report.details,...values])).rows[0] as {id:string});
  }catch(error){
    if(code(error)==='23505')throw new ContentError("You've already reported this. A moderator will look at it soon.",409);
    if(code(error)==='23514')throw new ContentError('This is no longer available to report.',404);
    throw error;
  }
}

export type QueueReview={id:string;rating:number;comment:string;state:string;kind:ResourceKind;resourceId:string;title:string;updatedAt:string};
export type QueueReport={id:string;category:string;details:string;status:string;resolution:string;createdAt:string;resolvedAt:string|null;
  target:'lesson'|'path'|'review';resourceId:string|null;revisionId:string|null;title:string;review:{id:string;rating:number;comment:string;state:string;kind:ResourceKind}|null;byParent:boolean};
const resourceTitle=`coalesce((SELECT title FROM lesson_revision WHERE id=r.revision_id),(SELECT title FROM path_revision WHERE id=r.revision_id),'Unavailable resource')`;
export async function moderationQueue(pool:Pool,actor:string){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const held=(await client.query(`SELECT r.id,r.rating,r.comment,r.state,r.updated_at,coalesce(r.lesson_id,r.path_id) AS resource,CASE WHEN r.lesson_id IS NULL THEN 'path' ELSE 'lesson' END AS kind,${resourceTitle} AS title
      FROM resource_review r WHERE r.state='held' ORDER BY r.updated_at LIMIT 100`)).rows;
    const reports=(await client.query(`SELECT c.*,coalesce(c.lesson_id,c.path_id,r.lesson_id,r.path_id) AS resource,
      coalesce((SELECT title FROM lesson_revision WHERE id=c.lesson_revision_id),(SELECT title FROM path_revision WHERE id=c.path_revision_id),CASE WHEN r.id IS NOT NULL THEN ${resourceTitle} END,'Unavailable resource') AS title,
      c.path_id IS NOT NULL AND NOT path_is_curated(c.path_id) AS by_parent,r.rating AS review_rating,r.comment AS review_comment,r.state AS review_state,CASE WHEN r.lesson_id IS NOT NULL THEN 'lesson' ELSE 'path' END AS review_kind
      FROM content_report c LEFT JOIN resource_review r ON r.id=c.review_id ORDER BY c.status='open' DESC,CASE WHEN c.status='open' THEN c.created_at END DESC,c.resolved_at DESC NULLS LAST LIMIT 120`)).rows;
    return {
      held:held.map((row):QueueReview=>({id:row.id,rating:row.rating,comment:row.comment,state:row.state,kind:row.kind,resourceId:row.resource,title:row.title,updatedAt:new Date(row.updated_at).toISOString()})),
      reports:reports.map((row):QueueReport=>({id:row.id,category:row.category,details:row.details,status:row.status,resolution:row.resolution,createdAt:new Date(row.created_at).toISOString(),resolvedAt:row.resolved_at?new Date(row.resolved_at).toISOString():null,
        target:row.review_id?'review':row.lesson_id?'lesson':'path',resourceId:row.resource,revisionId:row.lesson_revision_id??row.path_revision_id,title:row.title,
        review:row.review_id?{id:row.review_id,rating:row.review_rating,comment:row.review_comment,state:row.review_state,kind:row.review_kind}:null,byParent:row.by_parent===true}))
    };
  });
}
export async function moderateReview(pool:Pool,actor:string,id:unknown,action:unknown,note:unknown){
  const review=resourceId(id);if(action!=='publish'&&action!=='hide')throw new ContentError('Choose publish or hide.');
  const text=moderationNote(note,action==='hide');
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const result=await client.query('UPDATE resource_review SET state=$2,moderation_note=$3 WHERE id=$1 RETURNING id',[review,action==='hide'?'hidden':'visible',text]);
    if(!result.rowCount)throw new ContentError('This review could not be found.',404);
  });
}
export async function resolveReport(pool:Pool,actor:string,id:unknown,body:{action?:unknown;note?:unknown;hideReview?:unknown;stopSharing?:unknown}){
  const report=resourceId(id);if(body.action!=='resolve'&&body.action!=='dismiss')throw new ContentError('Choose resolve or dismiss.');
  const note=moderationNote(body.note,true);
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=(await client.query('SELECT status,review_id,path_id FROM content_report WHERE id=$1 FOR UPDATE',[report])).rows[0];
    if(!row)throw new ContentError('This report could not be found.',404);
    if(row.status!=='open')throw new ContentError('Another moderator has already decided this report. Reload to see it.',409);
    if(body.hideReview===true&&row.review_id)await client.query("UPDATE resource_review SET state='hidden',moderation_note=$2 WHERE id=$1",[row.review_id,note]);
    // A shared parent path (Spec 16) has no editor; moderators stop sharing it here.
    if(body.stopSharing===true&&body.action==='resolve'&&row.path_id)await client.query('SELECT stop_sharing_path($1,$2)',[row.path_id,note]);
    await client.query('UPDATE content_report SET status=$2,resolution=$3 WHERE id=$1',[report,body.action==='resolve'?'resolved':'dismissed',note]);
  });
}
