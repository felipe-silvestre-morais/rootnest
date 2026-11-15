import type {Pool} from 'pg';
import {withContentActor} from '../db/content-context';
import {assertReviewer} from '../editorial/service';
import {occasionFrom,type Occasion} from '@/features/occasions/registry';

// At-a-glance counts for the admin control centre. Row-level security still applies,
// so parents' unsubmitted drafts are never counted.
export type AdminOverview={pendingReviews:number;pendingFromParents:number;heldComments:number;openReports:number;curatedDrafts:number;openSuggestions:number;publishedLessons:number;publishedPaths:number;occasion:Occasion};
export async function adminOverview(pool:Pool,actor:string):Promise<AdminOverview>{return withContentActor(pool,actor,async client=>{
  await assertReviewer(client);
  const row=(await client.query(`SELECT
    (SELECT count(*)::int FROM lesson_revision WHERE status='pending') AS pending_reviews,
    (SELECT count(*)::int FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.status='pending' AND l.contributed) AS pending_from_parents,
    (SELECT count(*)::int FROM resource_review WHERE state='held') AS held_comments,
    (SELECT count(*)::int FROM content_report WHERE status='open') AS open_reports,
    (SELECT count(*)::int FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE p.kind='curated' AND r.status='draft') AS curated_drafts,
    (SELECT count(*)::int FROM subject_suggestion WHERE status='open') AS open_suggestions,
    (SELECT count(DISTINCT lesson_id)::int FROM lesson_revision WHERE status='approved' AND visibility='public') AS published_lessons,
    (SELECT count(DISTINCT path_id)::int FROM path_revision WHERE status='approved' AND visibility='public') AS published_paths,
    (SELECT occasion FROM site_occasion) AS occasion`)).rows[0];
  return {pendingReviews:row.pending_reviews,pendingFromParents:row.pending_from_parents,heldComments:row.held_comments,openReports:row.open_reports,curatedDrafts:row.curated_drafts,openSuggestions:row.open_suggestions,publishedLessons:row.published_lessons,publishedPaths:row.published_paths,occasion:occasionFrom(row.occasion)};
});}
