import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {reasonText,validateChecklist,validateSource,withdrawalCategories} from '@/features/editorial/checklist';
import {decisionActions,reviewPageSize,reviewPanelSize,reviewQuery,type ReviewQuery,type ReviewView} from '@/features/editorial/review-query';
import {withContentActor} from '../db/content-context';
import {signAssetLink} from '../media/links';
import {readAuthConfig} from '@/config/auth';

export async function assertReviewer(client:PoolClient){
  if(!(await client.query('SELECT app_can_review() AS allowed')).rows[0].allowed) throw new ContentError('Editorial review needs a moderator or administrator account.',403);
}
// Decision details travel with the transaction; migration 0013 validates and records them.
async function note(client:PoolClient,value:object){await client.query("SELECT set_config('entrello.editorial',$1,true)",[JSON.stringify(value)]);}
async function lockRevision(client:PoolClient,id:string){
  const row=(await client.query(`SELECT r.id,r.lesson_id,r.status,r.visibility,r.edit_version,r.title,r.description,r.objectives,r.parent_guidance,l.origin,l.owner_id=app_actor() AS is_author
    FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1 FOR UPDATE OF r`,[id])).rows[0];
  if(!row) throw new ContentError('This lesson could not be found.',404);
  return row;
}
const reviewer=async(client:PoolClient)=>(await client.query('SELECT app_can_review() AS allowed')).rows[0].allowed as boolean;

export async function submitForReview(pool:Pool,actor:string,id:string,editVersion:unknown){
  return withContentActor(pool,actor,async client=>{
    const row=await lockRevision(client,id);
    if(!row.is_author&&!(await reviewer(client))) throw new ContentError('Only the lesson author can submit it.',403);
    if(row.status!=='draft') throw new ContentError('Only drafts can be submitted for review.',409);
    if(editVersion!==row.edit_version) throw new ContentError('Save your latest changes before submitting.',409);
    if(!(await client.query('SELECT jsonb_array_length(tags) AS n FROM lesson_revision WHERE id=$1',[id])).rows[0].n) throw new ContentError('Add at least one tag so parents can find this lesson.');
    const pages=(await client.query('SELECT page_number,asset_id,alt_text FROM lesson_page WHERE revision_id=$1 ORDER BY page_number',[id])).rows;
    const problems=[
      !row.title.trim()&&'a title',!row.description.trim()&&'a summary',
      !pages.length&&'a page image',pages.some(page=>!page.asset_id)&&'complete images for every page'
    ].filter(Boolean);
    if(problems.length) throw new ContentError(`Before submitting, add ${problems.join(', ')}.`);
    await note(client,{action:'submit'});
    await client.query("UPDATE lesson_revision SET status='pending' WHERE id=$1",[id]);
  });
}
export async function returnToDraft(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    const row=await lockRevision(client,id);
    if(!row.is_author) throw new ContentError('Only the author can take a lesson out of review.',403);
    if(row.status!=='pending') throw new ContentError('This lesson is not waiting for review.',409);
    await note(client,{action:'return'});
    await client.query("UPDATE lesson_revision SET status='draft' WHERE id=$1",[id]);
  });
}

export type Decision={decision:'approve'|'changes'|'reject';reason?:unknown;checklist?:unknown;publish?:unknown;editVersion?:unknown};
// Approval is checked against the exact version the reviewer saw. The caller renders the PDF first.
export async function decide(pool:Pool,actor:string,id:string,body:Decision){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=await lockRevision(client,id);
    if(row.status!=='pending') throw new ContentError('This lesson is no longer waiting for review. Reload to see its current state.',409);
    if(body.editVersion!==row.edit_version) throw new ContentError('This lesson changed while you were reviewing. Reload and review again.',409);
    if(body.decision==='changes'){await note(client,{action:'changes',reason:reasonText(body.reason)});await client.query("UPDATE lesson_revision SET status='draft' WHERE id=$1",[id]);return;}
    if(body.decision==='reject'){await note(client,{action:'reject',reason:reasonText(body.reason)});await client.query("UPDATE lesson_revision SET status='rejected' WHERE id=$1",[id]);return;}
    if(body.decision!=='approve') throw new ContentError('Choose approve, request changes or reject.');
    const sources=(await client.query('SELECT count(*)::int AS n FROM revision_source WHERE revision_id=$1',[id])).rows[0].n>0;
    const checklist=validateChecklist(body.checklist,row.origin==='ai',sources);
    await note(client,{action:'approve',checklist,reason:reasonText(body.reason,false)});
    await client.query("UPDATE lesson_revision SET status='approved',visibility=$2 WHERE id=$1",[id,body.publish===true?'public':'private']);
  });
}
// Cheap approval checks, run before the PDF render so mistakes are reported instantly. decide() re-checks under lock.
export async function checkApproval(pool:Pool,actor:string,id:string,body:Decision){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=(await client.query('SELECT r.status,r.edit_version,l.origin,(SELECT count(*)::int FROM revision_source s WHERE s.revision_id=r.id) AS sources FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1',[id])).rows[0];
    if(!row) throw new ContentError('This lesson could not be found.',404);
    if(row.status!=='pending') throw new ContentError('This lesson is no longer waiting for review. Reload to see its current state.',409);
    if(body.editVersion!==row.edit_version) throw new ContentError('This lesson changed while you were reviewing. Reload and review again.',409);
    validateChecklist(body.checklist,row.origin==='ai',row.sources>0);
  });
}
export async function setPublished(pool:Pool,actor:string,id:string,publish:boolean,reason:unknown){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const row=await lockRevision(client,id);
    if(row.status!=='approved') throw new ContentError('Only approved lessons can be published or unpublished.',409);
    if((row.visibility==='public')===publish) throw new ContentError(publish?'This lesson is already published.':'This lesson is not published.',409);
    await note(client,{action:publish?'publish':'unpublish',reason:reasonText(reason,!publish)});
    await client.query('UPDATE lesson_revision SET visibility=$2 WHERE id=$1',[id,publish?'public':'private']);
  });
}
export async function withdraw(pool:Pool,actor:string,id:string,category:unknown,reason:unknown){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    if(typeof category!=='string'||!(category in withdrawalCategories)) throw new ContentError('Choose why the lesson is withdrawn.');
    const row=await lockRevision(client,id);
    if(row.status!=='approved') throw new ContentError('Only approved lessons can be withdrawn.',409);
    await note(client,{action:'withdraw',category,reason:reasonText(reason)});
    await client.query("UPDATE lesson_revision SET status='withdrawn' WHERE id=$1",[id]);
  });
}
export async function reinstate(pool:Pool,actor:string,id:string,reason:unknown){
  return withContentActor(pool,actor,async client=>{
    if(!(await client.query('SELECT app_is_admin() AS allowed')).rows[0].allowed) throw new ContentError('Only an administrator can reinstate a withdrawn lesson.',403);
    const row=await lockRevision(client,id);
    if(row.status!=='withdrawn') throw new ContentError('Only withdrawn lessons can be reinstated.',409);
    await note(client,{action:'reinstate',reason:reasonText(reason)});
    await client.query("UPDATE lesson_revision SET status='approved' WHERE id=$1",[id]);
  });
}

export async function addSource(pool:Pool,actor:string,id:string,body:unknown){
  const source=validateSource(body);
  return withContentActor(pool,actor,async client=>{
    const row=await lockRevision(client,id);
    if(!['draft','pending'].includes(row.status)) throw new ContentError('Sources are frozen once a decision is made.',409);
    if((await client.query('SELECT count(*)::int AS n FROM revision_source WHERE revision_id=$1',[id])).rows[0].n>=20) throw new ContentError('Record up to 20 sources.');
    return (await client.query('INSERT INTO revision_source(revision_id,title,url,note,added_by) VALUES($1,$2,$3,$4,$5) RETURNING id',[id,source.title,source.url,source.note,actor])).rows[0] as {id:string};
  });
}
export async function removeSource(pool:Pool,actor:string,id:string,sourceId:string){
  return withContentActor(pool,actor,async client=>{
    const result=await client.query('DELETE FROM revision_source WHERE id=$1 AND revision_id=$2',[sourceId,id]);
    if(!result.rowCount) throw new ContentError('This source could not be removed.',404);
  });
}

export type ReviewItem={id:string;title:string;revisionNumber:number;status:string;visibility:string;ageMin:number;ageMax:number;origin:string;contributed:boolean;isAuthor:boolean;subject:string;changedAt:string|null;pages:number;image:string|null;editVersion:number;sources:number};
export type ReviewDecision={id:string;revisionId:string|null;title:string;revisionNumber:number;action:string;reason:string;category:string;checklist:Record<string,boolean>;sources:{title:string;url?:string;note?:string}[];
  selfReview:boolean;toVisibility:string|null;createdAt:string;byMe:boolean;actorName:string|null};
const viewStates:Record<Exclude<ReviewView,'decisions'>,string>={waiting:"r.status='pending'",published:"r.status='approved' AND r.visibility='public'",private:"r.status='approved' AND r.visibility='private'",withdrawn:"r.status='withdrawn'"};
const decisionList=decisionActions.map(action=>`'${action}'`).join(',');
const like=(text:string)=>`%${text.replace(/[\\%_]/g,match=>`\\${match}`)}%`;
// One list of lessons in a review state, with the search and filters; changedAt is when it was submitted or last decided.
async function reviewLessons(client:PoolClient,actor:string,view:Exclude<ReviewView,'decisions'>,query:ReviewQuery,size:number,offset:number){
  const rows=(await client.query(`SELECT r.id,r.title,r.revision_number,r.status,r.visibility,r.edit_version,r.age_min,r.age_max,l.origin,l.contributed,l.owner_id=app_actor() AS is_author,s.name AS subject,c.changed_at,
      (SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id) AS pages,(SELECT count(*)::int FROM revision_source rs WHERE rs.revision_id=r.id) AS sources,(SELECT p.asset_id FROM lesson_page p WHERE p.revision_id=r.id ORDER BY p.page_number LIMIT 1) AS page_asset,count(*) OVER()::int AS total
    FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
      LEFT JOIN LATERAL (SELECT max(e.created_at) AS changed_at FROM editorial_event e WHERE e.revision_id=r.id) c ON true
    WHERE ${viewStates[view]} AND ($1='' OR r.title ILIKE $2 OR s.name ILIKE $2 OR t.title ILIKE $2 OR r.tags::text ILIKE $2)
      AND ($3::text IS NULL OR s.id=$3) AND ($4::int IS NULL OR $4 BETWEEN r.age_min AND r.age_max)
      AND CASE $5::text WHEN 'ai' THEN l.origin='ai' WHEN 'team' THEN l.origin<>'ai' AND NOT l.contributed WHEN 'parent' THEN l.contributed ELSE true END
    ORDER BY c.changed_at ${query.sort==='oldest'?'ASC':'DESC'} NULLS LAST,r.id LIMIT $6 OFFSET $7`,[query.q,like(query.q),query.subject,query.age,query.made,size,offset])).rows;
  // Page 1 as the small preview copy, through a signed link; the media route accepts links up to 60 seconds ahead.
  const secret=readAuthConfig(process.env).secret,expires=Math.floor(Date.now()/1000)+60;
  const items:ReviewItem[]=rows.map(row=>({id:row.id,title:row.title,revisionNumber:row.revision_number,status:row.status,visibility:row.visibility,ageMin:row.age_min,ageMax:row.age_max,origin:row.origin,contributed:row.contributed,
    isAuthor:row.is_author,subject:row.subject,changedAt:row.changed_at?.toISOString?.()??row.changed_at,pages:row.pages,editVersion:row.edit_version,sources:row.sources,
    image:row.page_asset?`/api/media/${row.page_asset}/file?variant=preview&expires=${expires}&signature=${signAssetLink(secret,row.page_asset,'preview',actor,expires)}`:null}));
  return {items,total:(rows[0]?.total as number|undefined)??0};
}
async function reviewDecisions(client:PoolClient,query:ReviewQuery,size:number,offset:number){
  const rows=(await client.query(`SELECT e.id,e.revision_id,e.title,e.revision_number,e.action,e.reason,e.category,e.checklist,e.sources,e.self_review,e.to_visibility,e.created_at,
      e.actor_id=app_actor() AS by_me,e.actor_id IS NULL AS actor_gone,CASE WHEN e.actor_id IS NOT NULL THEN admin_account_name(e.actor_id) END AS actor_name,count(*) OVER()::int AS total
    FROM editorial_event e WHERE e.action IN (${decisionList}) AND ($1::text IS NULL OR e.action=$1) AND (NOT $2 OR e.actor_id=app_actor()) AND ($3='' OR e.title ILIKE $4)
    ORDER BY e.created_at DESC,e.id LIMIT $5 OFFSET $6`,[query.action,query.mine,query.q,like(query.q),size,offset])).rows;
  const items:ReviewDecision[]=rows.map(row=>({id:row.id,revisionId:row.revision_id,title:row.title,revisionNumber:row.revision_number,action:row.action,reason:row.reason,category:row.category,checklist:row.checklist??{},
    sources:Array.isArray(row.sources)?row.sources:[],selfReview:row.self_review,toVisibility:row.to_visibility,createdAt:row.created_at.toISOString(),byMe:!!row.by_me,actorName:row.actor_gone?'A removed account':row.actor_name??null}));
  return {items,total:(rows[0]?.total as number|undefined)??0};
}
// The review page: counts for every list, then either the overview (waiting queue, the latest of each other list and
// recent decisions) or one full list. Filters apply to the list being searched; the overview's panels stay unfiltered.
export async function reviewQueue(pool:Pool,actor:string,query:ReviewQuery=reviewQuery({})){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const counts=(await client.query(`SELECT count(*) FILTER (WHERE r.status='pending')::int AS waiting,count(*) FILTER (WHERE r.status='approved' AND r.visibility='public')::int AS published,
        count(*) FILTER (WHERE r.status='approved' AND r.visibility='private')::int AS private,count(*) FILTER (WHERE r.status='withdrawn')::int AS withdrawn,
        (SELECT count(*)::int FROM editorial_event e WHERE e.action IN (${decisionList}) AND e.created_at>=now()-interval '7 days') AS week
      FROM lesson_revision r WHERE r.status IN ('pending','approved','withdrawn')`)).rows[0] as Record<Exclude<ReviewView,'decisions'>|'week',number>;
    const subjects=(await client.query('SELECT id,name FROM subject ORDER BY name')).rows as {id:string;name:string}[];
    const offset=(query.page-1)*reviewPageSize,none=reviewQuery({});
    if(query.view==='decisions') return {counts,subjects,list:null,decisions:await reviewDecisions(client,query,reviewPageSize,offset),panels:null};
    const list=await reviewLessons(client,actor,query.view,query,reviewPageSize,offset);
    if(query.view!=='waiting') return {counts,subjects,list,decisions:null,panels:null};
    const panel=(view:'published'|'private'|'withdrawn')=>reviewLessons(client,actor,view,{...none,sort:'newest'},reviewPanelSize,0);
    const panels={published:await panel('published'),private:await panel('private'),withdrawn:await panel('withdrawn')};
    return {counts,subjects,list,decisions:await reviewDecisions(client,none,reviewPanelSize,0),panels};
  });
}
export async function getReview(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    const revision=(await client.query(`SELECT r.*,l.origin,l.contributed,(SELECT a.accepted_at FROM contribution_agreement a WHERE a.revision_id=r.id) AS agreed_at,l.owner_id=app_actor() AS is_author,t.title AS topic,s.name AS subject,n.script AS read_aloud,n.audio_key IS NOT NULL AS read_aloud_audio,n.audio_script IS NOT DISTINCT FROM n.script AS read_aloud_fresh,n.audio_created_at AS read_aloud_at
      FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id LEFT JOIN lesson_narration n ON n.revision_id=r.id WHERE r.id=$1`,[id])).rows[0];
    const canReview=await reviewer(client);
    if(!revision||(!canReview&&!revision.is_author)) throw new ContentError('This lesson could not be found.',404);
    const pages=(await client.query(`SELECT p.page_number,p.alt_text,p.asset_id,m.filename,m.width,m.height,m.origin,m.rights,m.licence FROM lesson_page p LEFT JOIN media_asset m ON m.id=p.asset_id
      WHERE p.revision_id=$1 ORDER BY p.page_number`,[id])).rows;
    const sources=(await client.query('SELECT id,title,url,note,created_at FROM revision_source WHERE revision_id=$1 ORDER BY created_at',[id])).rows;
    const history=(await client.query('SELECT id,revision_id,revision_number,action,from_status,to_status,to_visibility,reason,category,checklist,sources,self_review,created_at,actor_id=app_actor() AS by_me FROM editorial_event WHERE lesson_id=$1 ORDER BY created_at DESC',[revision.lesson_id])).rows;
    const revisions=(await client.query('SELECT id,revision_number,status,visibility FROM lesson_revision WHERE lesson_id=$1 ORDER BY revision_number DESC',[revision.lesson_id])).rows;
    // Admin-only table: moderators simply see no AI trace link.
    const aiRequest=(await client.query('SELECT id FROM generation_request WHERE revision_id IN (SELECT id FROM lesson_revision WHERE lesson_id=$1) ORDER BY created_at LIMIT 1',[revision.lesson_id])).rows[0]?.id??null;
    const isAdmin=(await client.query('SELECT app_is_admin() AS admin')).rows[0].admin as boolean;
    return {revision,pages,sources,history,revisions,aiRequest,canReview,isAdmin};
  });
}
// Latest decision for Lesson Studio's status banner.
export async function latestDecision(client:PoolClient,id:string){
  return (await client.query("SELECT action,reason,created_at FROM editorial_event WHERE revision_id=$1 AND action IN ('changes_requested','rejected','approved','published','unpublished','withdrawn','reinstated') ORDER BY created_at DESC LIMIT 1",[id])).rows[0]??null;
}
