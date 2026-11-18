import { currentParent } from "@/server/auth/session";
import { getPool } from "@/server/db/client";
import { withContentActor } from "@/server/db/content-context";
import { track } from "@/server/analytics/track";
import { log } from "@/server/observability";

export async function GET(request:Request) {
  try {
    const parent=await currentParent(request.headers);
    if(!parent) return Response.json({message:"Please sign in to download your information."},{status:401});
    const content=await withContentActor(getPool(),parent.id,async client=>{
      const lessons=(await client.query(`SELECT l.id,l.created_at,l.primary_topic_id,l.origin,l.contributed,r.id AS revision_id,r.revision_number,r.title,r.description,r.age_min,r.age_max,r.tags,r.difficulty,r.objectives,r.prerequisites,r.parent_guidance,r.answers,r.status,r.visibility,r.created_at AS revision_created_at,r.approved_at,
        coalesce((SELECT jsonb_agg(jsonb_build_object('pageNumber',p.page_number,'assetId',p.asset_id,'description',p.alt_text,'pageType',p.page_type,'orientation',p.orientation,'content',p.content) ORDER BY p.page_number) FROM lesson_page p WHERE p.revision_id=r.id),'[]') AS pages,
        (SELECT a.pages FROM legacy_page_archive a WHERE a.revision_id=r.id) AS earlier_page_content
        FROM lesson l LEFT JOIN lesson_revision r ON r.lesson_id=l.id WHERE l.owner_id=$1`,[parent.id])).rows;
      const paths=(await client.query(`SELECT p.id,p.kind,p.subject_id,p.created_at,p.adapted_from_path_id,p.adapted_from_revision_id,p.adapted_from_title,r.sealed_at,r.id AS revision_id,r.revision_number,r.title,r.description,r.age_min,r.age_max,r.goal,r.prerequisites,r.tags,r.status,r.visibility,r.created_at AS revision_created_at,r.approved_at,
        coalesce((SELECT jsonb_agg(jsonb_build_object('lessonId',i.lesson_id,'lessonRevisionId',i.lesson_revision_id,'position',i.position) ORDER BY i.position) FROM path_item i WHERE i.path_revision_id=r.id),'[]') AS items
        FROM learning_path p LEFT JOIN path_revision r ON r.path_id=p.id WHERE p.owner_id=$1`,[parent.id])).rows;
      const media=(await client.query('SELECT id,role,state,filename,mime_type,byte_size,width,height,sha256,origin,rights,licence,created_at FROM media_asset WHERE owner_id=$1',[parent.id])).rows;
      // AI pilot requests are admin-only; RLS returns none for other accounts.
      const aiRequests=(await client.query('SELECT id,status,input,provider,prompt_version,revision_id,total_cost_usd,outcome,evaluation_rating,evaluation_usable,evaluation_notes,created_at,completed_at FROM generation_request WHERE owner_id=$1',[parent.id])).rows;
      const editorialDecisions=(await client.query('SELECT revision_id,revision_number,title,action,from_status,to_status,to_visibility,reason,category,self_review,created_at FROM editorial_event WHERE actor_id=$1 ORDER BY created_at',[parent.id])).rows;
      const savedLessons=(await client.query('SELECT lesson_id,revision_id,title,saved_at FROM saved_lesson WHERE user_id=$1',[parent.id])).rows;
      const savedPaths=(await client.query('SELECT path_id,revision_id,title,saved_at FROM saved_path WHERE user_id=$1',[parent.id])).rows;
      const pathDecisions=(await client.query('SELECT path_id,revision_id,action,reason,checklist,created_at FROM path_event WHERE actor_id=$1 ORDER BY created_at',[parent.id])).rows;
      const ratings=(await client.query('SELECT lesson_id,path_id,revision_id,rating,comment,state,moderation_note,created_at,updated_at FROM resource_review WHERE user_id=$1 ORDER BY created_at',[parent.id])).rows;
      const reports=(await client.query('SELECT lesson_id,lesson_revision_id,path_id,path_revision_id,review_id,category,details,status,resolution,created_at,resolved_at FROM content_report WHERE reporter_id=$1 ORDER BY created_at',[parent.id])).rows;
      // My Plan: RLS limits this to the account. Dates are the family's own times.
      const plan=(await client.query(`SELECT c.id,c.created_at,coalesce((SELECT jsonb_agg(jsonb_build_object('position',e.position,'title',e.title,'lessonId',e.lesson_id,'lessonRevisionId',e.lesson_revision_id,'pathId',e.path_id,'pathRevisionId',e.path_revision_id,'addedAt',e.added_at,'assignments',coalesce((SELECT jsonb_agg(jsonb_build_object('position',a.position,'lessonId',a.lesson_id,'lessonRevisionId',a.lesson_revision_id,'scheduledFor',a.scheduled_for,'retiredAt',a.retired_at,'reopenedAt',a.reopened_at,'completions',coalesce((SELECT jsonb_agg(jsonb_build_object('completedAt',x.completed_at,'lessonRevisionId',x.lesson_revision_id) ORDER BY x.completed_at) FROM lesson_completion x WHERE x.assignment_id=a.id),'[]')) ORDER BY a.position) FROM assigned_lesson a WHERE a.entry_id=e.id),'[]')) ORDER BY e.position) FROM curriculum_entry e WHERE e.curriculum_id=c.id),'[]') AS entries FROM curriculum c`)).rows[0]??null;
      // Spec 20: contribution agreements and the optional creator name.
      const contributionAgreements=(await client.query('SELECT revision_id,terms_version,own_work,rights_transfer,accepted_at FROM contribution_agreement WHERE user_id=$1 ORDER BY accepted_at',[parent.id])).rows;
      const creatorProfile=(await client.query('SELECT name,slug,public,hidden_at,hidden_reason,created_at,updated_at FROM creator_profile WHERE user_id=$1',[parent.id])).rows[0]??null;
      // Premium: the subscriptions and every subscribe or cancel, with the price at that moment.
      const subscriptions=(await client.query('SELECT id,plan,billing_interval,status,provider,started_at,current_period_end,canceled_at FROM subscription WHERE user_id=$1 ORDER BY started_at',[parent.id])).rows;
      const subscriptionEvents=(await client.query('SELECT subscription_id,kind,at,detail FROM subscription_event WHERE user_id=$1 ORDER BY at',[parent.id])).rows;
      return {lessons,paths,plan,contributionAgreements,creatorProfile,media,aiRequests,editorialDecisions,pathDecisions,savedLessons,savedPaths,ratings,reports,subscriptions,subscriptionEvents};
    });
    track(getPool(),"account_export",{headers:request.headers,actor:parent.id});
    return Response.json({exportedAt:new Date().toISOString(),profile:{id:parent.id,name:parent.name,email:parent.email,emailVerified:parent.emailVerified,image:parent.image,role:parent.role,createdAt:parent.createdAt,updatedAt:parent.updatedAt},...content},{headers:{"Cache-Control":"no-store","Content-Disposition":"attachment; filename=entrello-account.json"}});
  } catch(error) {log.error("api.operation_failed",error,{area:"account_export"});return Response.json({message:"We couldn't prepare your download. Please try again."},{status:503});}
}
