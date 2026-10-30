import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {reasonText,validateChecklist,validateSource,withdrawalCategories} from '@/features/editorial/checklist';
import {withContentActor} from '../db/content-context';

export async function assertReviewer(client:PoolClient){
  if(!(await client.query('SELECT app_can_review() AS allowed')).rows[0].allowed) throw new ContentError('Editorial review needs a moderator or administrator account.',403);
}
// Decision details travel with the transaction; migration 0013 validates and records them.
async function note(client:PoolClient,value:object){await client.query("SELECT set_config('rootnest.editorial',$1,true)",[JSON.stringify(value)]);}
async function lockRevision(client:PoolClient,id:string){
  const row=(await client.query(`SELECT r.id,r.lesson_id,r.status,r.visibility,r.edit_version,r.title,r.objectives,r.parent_guidance,l.origin,l.owner_id=app_actor() AS is_author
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
      !row.title.trim()&&'a title',!row.objectives.length&&'at least one learning goal',!row.parent_guidance.trim()&&'parent guidance',
      !pages.length&&'a page image',pages.some(page=>!page.asset_id)&&'complete images for every page',pages.some(page=>!page.alt_text.trim())&&'a description for every page'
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

export async function reviewQueue(pool:Pool,actor:string){
  return withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    // Pending oldest first (fair queue); decided lessons newest first.
    const lessons=(await client.query(`SELECT * FROM (SELECT r.id,r.title,r.revision_number,r.status,r.visibility,r.age_min,r.age_max,l.origin,l.contributed,l.owner_id=app_actor() AS is_author,s.name AS subject,
      (SELECT max(e.created_at) FROM editorial_event e WHERE e.revision_id=r.id) AS changed_at
      FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
      WHERE r.status IN ('pending','approved','withdrawn')) q
      ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END,CASE WHEN status='pending' THEN changed_at END ASC,changed_at DESC NULLS LAST LIMIT 200`)).rows;
    const recent=(await client.query('SELECT id,revision_id,title,revision_number,action,reason,category,self_review,created_at,actor_id=app_actor() AS by_me FROM editorial_event ORDER BY created_at DESC LIMIT 20')).rows;
    return {pending:lessons.filter(l=>l.status==='pending'),published:lessons.filter(l=>l.status==='approved'&&l.visibility==='public'),approvedPrivate:lessons.filter(l=>l.status==='approved'&&l.visibility==='private'),withdrawn:lessons.filter(l=>l.status==='withdrawn'),recent};
  });
}
export async function getReview(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    const revision=(await client.query(`SELECT r.*,l.origin,l.contributed,(SELECT a.accepted_at FROM contribution_agreement a WHERE a.revision_id=r.id) AS agreed_at,l.owner_id=app_actor() AS is_author,t.title AS topic,s.name AS subject
      FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id WHERE r.id=$1`,[id])).rows[0];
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
