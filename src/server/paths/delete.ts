import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';

// Deleting a Rootnest path (admins only; parents delete their own paths in My paths). A path that was never published is
// erased. One that was published stays for the families who saved or planned it, as a parent's deleted path does
// (migration 0025): it is made private and leaves the workshop. Its lessons can go too. A lesson that was never published
// is deleted; a published one is withdrawn. Parents' lessons and lessons used by another path are kept.
export type PathDeletePlan={title:string;published:boolean;families:number;lessons:{remove:number;withdraw:number;keptElsewhere:number;keptParents:number}};

async function lockPath(client:PoolClient,id:string){
  await assertAdmin(client);
  const row=(await client.query("SELECT r.path_id,r.title,p.kind,p.removed_at FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=$1",[id])).rows[0];
  if(!row||row.removed_at)throw new ContentError('This path could not be found. It may have been deleted already.',404);
  if(row.kind!=='curated')throw new ContentError("This path belongs to a parent. Only they can delete it.",409);
  await client.query('SELECT FROM learning_path WHERE id=$1 FOR UPDATE',[row.path_id]);
  return {pathId:row.path_id as string,title:row.title as string};
}
// The path's lessons and its planned lessons' AI drafts, sorted into what would happen to each.
async function lessonsOf(client:PoolClient,pathId:string){
  const rows=(await client.query(`WITH own AS (
      SELECT i.lesson_id FROM path_item i JOIN path_revision r ON r.id=i.path_revision_id WHERE r.path_id=$1
      UNION SELECT d.lesson_id FROM path_planned_lesson pl JOIN generation_request g ON g.input->>'plannedLessonId'=pl.id::text JOIN lesson_revision d ON d.id=g.revision_id WHERE pl.path_id=$1)
    SELECT l.id,l.contributed,
      EXISTS(SELECT FROM path_item i JOIN path_revision r ON r.id=i.path_revision_id WHERE i.lesson_id=l.id AND r.path_id<>$1) AS elsewhere,
      EXISTS(SELECT FROM lesson_revision r WHERE r.lesson_id=l.id AND r.approved_at IS NOT NULL) AS published,
      (SELECT array_agg(r.id) FROM lesson_revision r WHERE r.lesson_id=l.id AND r.status='approved') AS approved
    FROM own JOIN lesson l ON l.id=own.lesson_id`,[pathId])).rows as {id:string;contributed:boolean;elsewhere:boolean;published:boolean;approved:string[]|null}[];
  const ours=rows.filter(row=>!row.contributed&&!row.elsewhere);
  return {remove:ours.filter(row=>!row.published),withdraw:ours.filter(row=>row.published&&row.approved?.length),
    keptElsewhere:rows.filter(row=>!row.contributed&&row.elsewhere).length,keptParents:rows.filter(row=>row.contributed).length};
}
const families=async(client:PoolClient,pathId:string)=>((await client.query('SELECT path_family_count($1) AS n',[pathId])).rows[0].n??0) as number;
// What the confirmation dialog tells the admin before anything changes.
export async function pathDeletePlan(pool:Pool,actor:string,id:string):Promise<PathDeletePlan>{return withContentActor(pool,actor,async client=>{
  const {pathId,title}=await lockPath(client,id),lessons=await lessonsOf(client,pathId);
  const published=!!(await client.query('SELECT FROM path_revision WHERE path_id=$1 AND approved_at IS NOT NULL',[pathId])).rowCount;
  return {title,published,families:await families(client,pathId),lessons:{remove:lessons.remove.length,withdraw:lessons.withdraw.length,keptElsewhere:lessons.keptElsewhere,keptParents:lessons.keptParents}};
});}
// Returns the stored read-aloud files of deleted lessons, so the caller can remove them.
export async function deletePath(pool:Pool,actor:string,id:string,withLessons:boolean){return withContentActor(pool,actor,async client=>{
  const {pathId,title}=await lockPath(client,id);
  // An AI request still working on this path would write into it after it is gone.
  if((await client.query(`SELECT FROM generation_request g WHERE g.status IN ('queued','running') AND (g.path_revision_id IN (SELECT id FROM path_revision WHERE path_id=$1)
    OR g.input->>'pathRevisionId' IN (SELECT id::text FROM path_revision WHERE path_id=$1) OR g.input->>'plannedLessonId' IN (SELECT id::text FROM path_planned_lesson WHERE path_id=$1))`,[pathId])).rowCount)
    throw new ContentError('AI is still working on this path or one of its lessons. Wait until it finishes, then delete the path.',409);
  const lessons=withLessons?await lessonsOf(client,pathId):null;
  const published=!!(await client.query('SELECT FROM path_revision WHERE path_id=$1 AND approved_at IS NOT NULL',[pathId])).rowCount;
  if(published){
    if((await client.query("SELECT FROM path_revision WHERE path_id=$1 AND status='approved' AND visibility='public'",[pathId])).rowCount){
      await client.query("SELECT set_config('rootnest.path_decision',$1,true)",[JSON.stringify({action:'unpublish',reason:'Deleted by an admin.',checklist:{}})]);
      await client.query("UPDATE path_revision SET visibility='private' WHERE path_id=$1 AND status='approved' AND visibility='public'",[pathId]);
    }
    for(const table of ['path_publish_request','path_planned_lesson'])await client.query(`DELETE FROM ${table} WHERE path_id=$1`,[pathId]);
    await client.query('UPDATE learning_path SET removed_at=now() WHERE id=$1',[pathId]);
  }else{
    if((await client.query('SELECT FROM curriculum_entry WHERE path_id=$1 LIMIT 1',[pathId])).rowCount)throw new ContentError('This path is in a family plan, so it cannot be deleted.',409);
    await client.query('DELETE FROM learning_path WHERE id=$1',[pathId]);
  }
  const result={deleted:true,hidden:published,lessonsDeleted:0,lessonsWithdrawn:0,audio:[] as string[]};
  if(!lessons)return result;
  for(const lesson of lessons.withdraw)for(const revision of lesson.approved!){
    await client.query("SELECT set_config('rootnest.editorial',$1,true)",[JSON.stringify({action:'withdraw',category:'other',reason:`Removed with the learning path “${title}”.`.slice(0,2000)})]);
    await client.query("UPDATE lesson_revision SET status='withdrawn' WHERE id=$1",[revision]);
  }
  result.lessonsWithdrawn=lessons.withdraw.length;
  // A lesson still listed in a path (a published path kept for families) is not deleted.
  const removable=(await client.query('SELECT l.id FROM lesson l WHERE l.id=ANY($1::uuid[]) AND NOT EXISTS(SELECT FROM path_item i WHERE i.lesson_id=l.id) FOR UPDATE',[lessons.remove.map(row=>row.id)])).rows.map(row=>row.id as string);
  result.audio=(await client.query('SELECT n.audio_key FROM lesson_narration n JOIN lesson_revision r ON r.id=n.revision_id WHERE r.lesson_id=ANY($1::uuid[]) AND n.audio_key IS NOT NULL',[removable])).rows.map(row=>row.audio_key as string);
  await client.query('DELETE FROM curriculum_entry WHERE lesson_id=ANY($1::uuid[])',[removable]);
  await client.query('DELETE FROM lesson WHERE id=ANY($1::uuid[])',[removable]);
  result.lessonsDeleted=removable.length;
  return result;
});}
