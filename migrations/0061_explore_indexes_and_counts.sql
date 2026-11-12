-- Indexes for lookups that read whole tables on busy pages (12 November 2026).
-- 1. lesson_counts counts a lesson's saves on every lesson page. saved_lesson's key starts with user_id, so it could
--    not find one lesson's saves without reading all of them. The same holds for saved paths.
CREATE INDEX saved_lesson_lesson ON saved_lesson(lesson_id);
CREATE INDEX saved_path_path ON saved_path(path_id);
-- 2. Explore's "popular lately" step reads saves and downloads since a date (recent_lesson_activity and
--    recent_path_activity, migration 0048).
CREATE INDEX saved_lesson_recent ON saved_lesson(saved_at);
CREATE INDEX saved_path_recent ON saved_path(saved_at);
CREATE INDEX lesson_stat_day_day ON lesson_stat_day(day);
-- 3. Clearing expired sign-ins (npm run auth:prune).
CREATE INDEX auth_session_expires ON auth_session("expiresAt");

-- Page-view totals are now collected in the app for a few seconds and added in one call, so a busy page no longer
-- waits on the day's row once per visit. Totals only, as before.
CREATE FUNCTION record_funnel_event(name text,amount integer) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 INSERT INTO funnel_daily(day,event,total) SELECT (now() AT TIME ZONE 'UTC')::date,name,amount WHERE amount>0
 ON CONFLICT(day,event) DO UPDATE SET total=funnel_daily.total+EXCLUDED.total
$$;
REVOKE ALL ON FUNCTION record_funnel_event(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_funnel_event(text,integer) TO rootnest_content;
