-- Faster access checks (6 November 2026). Who can see and change what is unchanged; the checks only run in a cheaper order.
-- Explore spent most of its time here: every row read ran several nested checks, one database lookup each.
-- 1. Read checks try "public and approved" first, and skip the owner, reviewer and saved-copy checks when nobody is
--    signed in (each of those is false without a signed-in person).

CREATE OR REPLACE FUNCTION can_read_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND ((visibility='public' AND status='approved') OR (app_actor() IS NOT NULL AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id) OR saved_lesson_access(id)))))
$$;
CREATE OR REPLACE FUNCTION can_edit_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_actor() IS NOT NULL AND EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id)))
$$;
CREATE OR REPLACE FUNCTION can_read_lesson(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision WHERE lesson_id=target AND visibility='public' AND status='approved')
  OR (app_actor() IS NOT NULL AND (owns_lesson(target) OR EXISTS(SELECT FROM lesson_revision WHERE lesson_id=target AND (reviewer_can_see_revision(id) OR saved_lesson_access(id)))))
$$;
CREATE OR REPLACE FUNCTION can_read_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND (
  (r.visibility='public' AND r.status='approved' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')))
  OR (app_actor() IS NOT NULL AND (owns_path(r.path_id) OR app_is_admin() OR (app_can_review() AND path_is_curated(r.path_id)) OR saved_path_access(r.id)))))
$$;
CREATE OR REPLACE FUNCTION can_edit_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_actor() IS NOT NULL AND EXISTS(SELECT FROM path_revision WHERE id=target AND (owns_path(path_id) OR app_is_admin() OR (app_can_review() AND path_is_curated(path_id))))
$$;
CREATE OR REPLACE FUNCTION can_read_path(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT (app_actor() IS NOT NULL AND (owns_path(target) OR app_is_admin() OR (app_can_review() AND path_is_curated(target))))
  OR EXISTS(SELECT FROM path_revision WHERE path_id=target AND can_read_path_revision(id))
$$;


-- 2. A role check written as (SELECT app_can_review()) runs once per query instead of once per row.

ALTER POLICY ai_pilot_control_admin ON ai_pilot_control USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY report_decide ON content_report USING((SELECT app_can_review())) WITH CHECK((SELECT app_can_review()));
ALTER POLICY report_read ON content_report USING(reporter_id=app_actor() OR (SELECT app_can_review()));
ALTER POLICY agreement_read ON contribution_agreement USING(user_id=app_actor() OR (SELECT app_can_review()));
ALTER POLICY creator_read ON creator_profile USING(user_id=app_actor() OR (SELECT app_can_review()) OR (public AND hidden_at IS NULL));
ALTER POLICY editorial_event_read ON editorial_event USING((lesson_id IS NOT NULL AND owns_lesson(lesson_id)) OR ((SELECT app_can_review()) AND (revision_id IS NULL OR reviewer_can_see_revision(revision_id) OR NOT lesson_is_contributed(lesson_id))));
ALTER POLICY funnel_read ON funnel_daily USING((SELECT app_can_review()));
ALTER POLICY generation_attempt_admin ON generation_attempt USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY generation_request_admin ON generation_request USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY path_delete ON learning_path USING(owns_path(id) OR ((SELECT app_is_admin()) AND kind='curated'));
ALTER POLICY path_insert ON learning_path WITH CHECK(owner_id=app_actor() OR (SELECT app_is_admin()));
ALTER POLICY path_read ON learning_path USING(owner_id=app_actor() OR (SELECT app_is_admin()) OR ((SELECT app_can_review()) AND kind='curated') OR can_read_path(id));
ALTER POLICY path_update ON learning_path USING(owns_path(id) OR (SELECT app_is_admin()) OR ((SELECT app_can_review()) AND kind='curated')) WITH CHECK(owner_id=app_actor() OR (SELECT app_is_admin()) OR ((SELECT app_can_review()) AND kind='curated'));
ALTER POLICY legacy_media_insert ON legacy_archive_asset WITH CHECK((SELECT app_is_admin()) AND can_edit_lesson_revision(revision_id) AND can_use_asset(asset_id));
ALTER POLICY legacy_archive_insert ON legacy_page_archive WITH CHECK((SELECT app_is_admin()) AND can_edit_lesson_revision(revision_id));
ALTER POLICY legacy_archive_read ON legacy_page_archive USING((SELECT app_can_review()) OR EXISTS(SELECT FROM lesson_revision r WHERE r.id=revision_id AND owns_lesson(r.lesson_id)));
ALTER POLICY lesson_delete ON lesson USING(owns_lesson(id) OR (SELECT app_is_admin()));
ALTER POLICY lesson_insert ON lesson WITH CHECK(owner_id=app_actor() OR (SELECT app_is_admin()));
ALTER POLICY lesson_read ON lesson USING(owner_id=app_actor() OR ((SELECT app_can_review()) AND NOT contributed) OR can_read_lesson(id));
ALTER POLICY lesson_update ON lesson USING(owns_lesson(id) OR ((SELECT app_can_review()) AND can_read_lesson(id))) WITH CHECK(owner_id=app_actor() OR (SELECT app_can_review()));
ALTER POLICY lesson_change_add ON lesson_change WITH CHECK((SELECT app_is_admin()) AND actor_id=app_actor());
ALTER POLICY lesson_change_read ON lesson_change USING((SELECT app_can_review()));
ALTER POLICY lesson_narration_add ON lesson_narration WITH CHECK((SELECT app_is_admin()));
ALTER POLICY lesson_narration_change ON lesson_narration USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY lesson_narration_remove ON lesson_narration USING((SELECT app_is_admin()));
ALTER POLICY media_delete ON media_asset USING((SELECT app_is_admin()) OR owner_id=app_actor());
ALTER POLICY media_update ON media_asset USING(owner_id=app_actor() OR (SELECT app_is_admin())) WITH CHECK(owner_id=app_actor() OR (SELECT app_is_admin()));
ALTER POLICY path_change_add ON path_change WITH CHECK((SELECT app_is_admin()) AND actor_id=app_actor());
ALTER POLICY path_change_read ON path_change USING((SELECT app_can_review()) OR owns_path(path_id));
ALTER POLICY path_event_read ON path_event USING((SELECT app_can_review()) OR owns_path(path_id));
ALTER POLICY path_planned_lesson_read ON path_planned_lesson USING((SELECT app_can_review()));
ALTER POLICY path_planned_lesson_write ON path_planned_lesson USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY path_publish_request_read ON path_publish_request USING((SELECT app_can_review()));
ALTER POLICY path_publish_request_write ON path_publish_request USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY path_revision_write ON path_revision USING(owns_path(path_id) OR (SELECT app_is_admin()) OR ((SELECT app_can_review()) AND (path_is_curated(path_id) OR approved_at IS NOT NULL))) WITH CHECK(owns_path(path_id) OR (SELECT app_is_admin()) OR ((SELECT app_can_review()) AND (path_is_curated(path_id) OR approved_at IS NOT NULL)));
ALTER POLICY review_read ON resource_review USING(user_id=app_actor() OR (SELECT app_can_review()) OR
 (state='visible' AND (lesson_id IS NOT NULL AND can_read_lesson(lesson_id) OR path_id IS NOT NULL AND can_read_path(path_id))));
ALTER POLICY review_update ON resource_review USING(user_id=app_actor() OR (SELECT app_can_review())) WITH CHECK(user_id=app_actor() OR (SELECT app_can_review()));
ALTER POLICY subject_write ON subject USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY suggestion_decide ON subject_suggestion USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY suggestion_read ON subject_suggestion USING(user_id=app_actor() OR (SELECT app_is_admin()));
ALTER POLICY topic_write ON topic USING((SELECT app_is_admin())) WITH CHECK((SELECT app_is_admin()));
ALTER POLICY media_read ON media_asset USING(owner_id=app_actor() OR (state='ready' AND (asset_is_public(id) OR EXISTS(SELECT FROM revision_asset a WHERE a.asset_id=media_asset.id AND saved_lesson_access(a.revision_id)))) OR ((SELECT app_can_review()) AND reviewer_can_see_asset(id)));

-- 3. A "FOR ALL" edit rule also applies to reads, and Postgres ran it before the read rule on every row. Editing is
--    always within reading for these tables, so the edit rules now cover only adding, changing and removing.

DROP POLICY lesson_page_write ON lesson_page;
CREATE POLICY lesson_page_write_insert ON lesson_page FOR INSERT TO rootnest_content WITH CHECK(can_edit_lesson_revision(revision_id));
CREATE POLICY lesson_page_write_update ON lesson_page FOR UPDATE TO rootnest_content USING(can_edit_lesson_revision(revision_id)) WITH CHECK(can_edit_lesson_revision(revision_id));
CREATE POLICY lesson_page_write_delete ON lesson_page FOR DELETE TO rootnest_content USING(can_edit_lesson_revision(revision_id));
DROP POLICY lesson_revision_write ON lesson_revision;
CREATE POLICY lesson_revision_write_insert ON lesson_revision FOR INSERT TO rootnest_content WITH CHECK(app_actor() IS NOT NULL AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id)));
CREATE POLICY lesson_revision_write_update ON lesson_revision FOR UPDATE TO rootnest_content USING(app_actor() IS NOT NULL AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id))) WITH CHECK(app_actor() IS NOT NULL AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id)));
CREATE POLICY lesson_revision_write_delete ON lesson_revision FOR DELETE TO rootnest_content USING(app_actor() IS NOT NULL AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id)));
DROP POLICY path_item_write ON path_item;
CREATE POLICY path_item_write_insert ON path_item FOR INSERT TO rootnest_content WITH CHECK(can_edit_path_revision(path_revision_id) AND can_reuse_lesson_revision(lesson_revision_id));
CREATE POLICY path_item_write_update ON path_item FOR UPDATE TO rootnest_content USING(can_edit_path_revision(path_revision_id)) WITH CHECK(can_edit_path_revision(path_revision_id) AND can_reuse_lesson_revision(lesson_revision_id));
CREATE POLICY path_item_write_delete ON path_item FOR DELETE TO rootnest_content USING(can_edit_path_revision(path_revision_id));
DROP POLICY asset_ref_write ON revision_asset;
CREATE POLICY asset_ref_write_insert ON revision_asset FOR INSERT TO rootnest_content WITH CHECK(can_edit_lesson_revision(revision_id) AND can_use_asset(asset_id));
CREATE POLICY asset_ref_write_update ON revision_asset FOR UPDATE TO rootnest_content USING(can_edit_lesson_revision(revision_id)) WITH CHECK(can_edit_lesson_revision(revision_id) AND can_use_asset(asset_id));
CREATE POLICY asset_ref_write_delete ON revision_asset FOR DELETE TO rootnest_content USING(can_edit_lesson_revision(revision_id));
DROP POLICY revision_source_write ON revision_source;
CREATE POLICY revision_source_write_insert ON revision_source FOR INSERT TO rootnest_content WITH CHECK(can_edit_lesson_revision(revision_id));
CREATE POLICY revision_source_write_update ON revision_source FOR UPDATE TO rootnest_content USING(can_edit_lesson_revision(revision_id)) WITH CHECK(can_edit_lesson_revision(revision_id));
CREATE POLICY revision_source_write_delete ON revision_source FOR DELETE TO rootnest_content USING(can_edit_lesson_revision(revision_id));

-- 4. These checks run once per row. Postgres 17 plans a SQL-language function again on every call (about half a
--    millisecond each), while PL/pgSQL keeps the plan. Each boolean check keeps its exact body, read from the catalogue.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS args,p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
  WHERE n.nspname='public' AND l.lanname='sql' AND p.prosecdef AND p.prorettype='boolean'::regtype AND p.proname=ANY(ARRAY['app_can_review','app_is_admin','asset_is_public',
   'can_edit_lesson_revision','can_edit_path_revision','can_read_lesson','can_read_lesson_revision','can_read_path','can_read_path_revision','can_reuse_lesson_revision','can_use_asset',
   'lesson_is_contributed','owns_assignment','owns_curriculum','owns_lesson','owns_path','path_is_curated','reviewer_can_see_asset','reviewer_can_see_revision','saved_lesson_access','saved_path_access'])
 LOOP
  EXECUTE format('CREATE OR REPLACE FUNCTION %I(%s) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS %L',f.proname,f.args,'BEGIN RETURN ('||f.prosrc||'); END');
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION rating_summary(kind text,target uuid) RETURNS TABLE(average numeric,total integer,stars integer[]) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN RETURN QUERY
 SELECT round(avg(r.rating)::numeric,1),count(*)::int,
  ARRAY[count(*) FILTER(WHERE r.rating=1),count(*) FILTER(WHERE r.rating=2),count(*) FILTER(WHERE r.rating=3),count(*) FILTER(WHERE r.rating=4),count(*) FILTER(WHERE r.rating=5)]::int[]
 FROM resource_review r WHERE r.state<>'hidden' AND CASE WHEN rating_summary.kind='lesson' THEN r.lesson_id=rating_summary.target ELSE r.path_id=rating_summary.target END
  AND (SELECT CASE WHEN rating_summary.kind='lesson' THEN can_read_lesson(rating_summary.target) ELSE can_read_path(rating_summary.target) END);
END $$;

-- 5. A published lesson version is readable by everyone, so the read rule says so before calling the full check. The
--    owner and reviewer checks use the row itself, as the old edit rule did: a version just added and returned by its
--    INSERT is not yet visible to the full check, which looks the version up.
ALTER POLICY lesson_revision_read ON lesson_revision USING((visibility='public' AND status='approved') OR (app_actor() IS NOT NULL AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id))) OR can_read_lesson_revision(id));

-- 6. Postgres guesses 1000 rows for a function that returns rows. Explore's lesson query calls rating_summary once per
--    lesson, so the guess made the query look huge and Postgres compiled it to machine code first (JIT): about 60 ms of
--    a 70 ms query. The functions say what they really return, and JIT is off: the queries here are always small.
ALTER FUNCTION rating_summary(text,uuid) ROWS 1;
ALTER FUNCTION lesson_counts(uuid) ROWS 1;
ALTER FUNCTION recent_lesson_activity(timestamptz) ROWS 20;
ALTER FUNCTION recent_path_activity(timestamptz) ROWS 20;
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET jit = off',current_database());
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'Could not turn JIT off for this database; ask its owner to run ALTER DATABASE ... SET jit = off.';
END $$;
