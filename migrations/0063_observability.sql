-- Observability (docs/operations/observability.md).
-- Numbered 0063 so it never collides with another branch's 0062.

-- 1. Product analytics events. A signed-in parent appears only as actor_ref, an HMAC of the account id that
-- can't be turned back into it; visitors who aren't signed in have no reference at all. dims holds a few
-- catalogued content attributes (src/server/analytics/events.ts), never free text, ids or search words.
CREATE TABLE analytics_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  event text NOT NULL CHECK(event ~ '^[a-z_]{2,40}$'),
  actor_ref text CHECK(actor_ref ~ '^[A-Za-z0-9_-]{8,32}$'),
  dims jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(dims)='object' AND length(dims::text)<=400)
);
CREATE INDEX analytics_event_event_at ON analytics_event(event,at);
CREATE INDEX analytics_event_actor_at ON analytics_event(actor_ref,at) WHERE actor_ref IS NOT NULL;
CREATE INDEX analytics_event_at ON analytics_event(at);
ALTER TABLE analytics_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY analytics_event_staff_read ON analytics_event FOR SELECT TO rootnest_content USING(app_can_review());
GRANT SELECT ON analytics_event TO rootnest_content;

-- The app writes batches through this function only, so the runtime role can't change or read other rows.
CREATE FUNCTION record_analytics_events(batch jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  INSERT INTO analytics_event(at,event,actor_ref,dims)
  SELECT least(coalesce((e->>'at')::timestamptz,now()),now()),e->>'event',nullif(e->>'actor_ref',''),coalesce(e->'dims','{}'::jsonb)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(batch)='array' THEN batch ELSE '[]'::jsonb END) AS e
  LIMIT 5000
$$;
REVOKE ALL ON FUNCTION record_analytics_events(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_analytics_events(jsonb) TO rootnest_content;

-- Kept for 13 months (npm run auth:prune).
CREATE FUNCTION prune_analytics_events() RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  WITH gone AS (DELETE FROM analytics_event WHERE at<now()-interval '13 months' RETURNING 1) SELECT count(*) FROM gone
$$;
REVOKE ALL ON FUNCTION prune_analytics_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION prune_analytics_events() TO rootnest_content;

-- 2. Monitoring. rootnest_monitoring is a NOLOGIN role; the login that the OpenTelemetry Collector and Grafana use
-- (rootnest_monitor, created by npm run db:setup locally and by the deployment bootstrap) is granted it and
-- pg_monitor. It sees aggregates only, through these functions, plus the pseudonymous analytics events.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='rootnest_monitoring') THEN
    CREATE ROLE rootnest_monitoring NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
CREATE SCHEMA monitoring;
REVOKE ALL ON SCHEMA monitoring FROM PUBLIC;
GRANT USAGE ON SCHEMA monitoring TO rootnest_monitoring;

-- AI pilot queue: how many requests wait or run, the oldest one's age, and expired locks (a stuck worker).
CREATE FUNCTION monitoring.ai_queue() RETURNS TABLE(kind text,status text,requests bigint,oldest_age_seconds double precision,expired_locks bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT k.kind,s.status,count(g.id),coalesce(extract(epoch FROM now()-min(g.created_at)),0)::double precision,
    count(g.id) FILTER (WHERE g.status='running' AND g.locked_until<now())
  FROM (VALUES('lesson'),('path'),('upload'),('page_edit'),('details_refresh'),('path_cover')) AS k(kind)
  CROSS JOIN (VALUES('queued'),('running')) AS s(status)
  LEFT JOIN generation_request g ON g.kind=k.kind AND g.status=s.status
  GROUP BY k.kind,s.status
$$;
-- AI spend this month (all providers) and calls whose cost is uncertain in the last day.
CREATE FUNCTION monitoring.ai_spend() RETURNS TABLE(month_usd double precision,uncertain_last_day bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)) FILTER (WHERE created_at>=date_trunc('month',now())),0)::double precision,
    count(*) FILTER (WHERE status='uncertain' AND created_at>now()-interval '1 day')
  FROM generation_attempt
$$;
-- Account email outbox: messages by status, the oldest pending one, and failures in the last hour.
CREATE FUNCTION monitoring.email_outbox() RETURNS TABLE(status text,messages bigint,oldest_age_seconds double precision,failed_last_hour bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT s.status,count(o.id),coalesce(extract(epoch FROM now()-min(o.created_at)),0)::double precision,
    (SELECT count(*) FROM auth_email_outbox f WHERE f.status='failed' AND f.created_at>now()-interval '1 hour')
  FROM (VALUES('pending'),('sending'),('failed')) AS s(status)
  LEFT JOIN auth_email_outbox o ON o.status=s.status AND (s.status<>'failed' OR o.created_at>now()-interval '1 day')
  GROUP BY s.status
$$;
-- Storage objects waiting to be deleted (npm run storage:cleanup).
CREATE FUNCTION monitoring.media_deletion() RETURNS TABLE(pending bigint,oldest_age_seconds double precision,max_attempts integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT count(*),coalesce(extract(epoch FROM now()-min(created_at)),0)::double precision,coalesce(max(attempts),0) FROM media_deletion
$$;
-- Work waiting for moderators and editors.
CREATE FUNCTION monitoring.content_queue() RETURNS TABLE(pending_reviews bigint,held_comments bigint,open_reports bigint,published_lessons bigint,published_paths bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT (SELECT count(*) FROM lesson_revision WHERE status='pending'),
    (SELECT count(*) FROM resource_review WHERE state='held'),
    (SELECT count(*) FROM content_report WHERE status='open'),
    (SELECT count(DISTINCT lesson_id) FROM lesson_revision WHERE status='approved' AND visibility='public'),
    (SELECT count(DISTINCT path_id) FROM path_revision WHERE status='approved' AND visibility='public')
$$;
-- Accounts (totals only) for the product dashboard.
CREATE FUNCTION monitoring.accounts() RETURNS TABLE(accounts bigint,verified bigint,created_last_day bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT count(*),count(*) FILTER (WHERE "emailVerified"),count(*) FILTER (WHERE "createdAt">now()-interval '1 day') FROM auth_user
$$;
-- Database load: busy and stuck connections, lock waits and the oldest open transaction.
CREATE FUNCTION monitoring.db_activity() RETURNS TABLE(active bigint,idle_in_transaction bigint,waiting_on_locks bigint,long_running bigint,oldest_transaction_seconds double precision)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT count(*) FILTER (WHERE state='active'),count(*) FILTER (WHERE state LIKE 'idle in transaction%'),
    count(*) FILTER (WHERE wait_event_type='Lock'),count(*) FILTER (WHERE state='active' AND now()-query_start>interval '30 seconds'),
    coalesce(max(extract(epoch FROM now()-xact_start)),0)::double precision
  FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()
$$;
-- Query statistics from pg_stat_statements (normalised statements, no parameter values). Zeros with available=0
-- when the extension is not installed, so the collector never errors.
CREATE FUNCTION monitoring.statements() RETURNS TABLE(available integer,calls double precision,total_seconds double precision,slow_statements bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF to_regclass('pg_stat_statements') IS NULL THEN RETURN QUERY SELECT 0,0::double precision,0::double precision,0::bigint; RETURN; END IF;
  RETURN QUERY EXECUTE 'SELECT 1,coalesce(sum(calls),0)::double precision,(coalesce(sum(total_exec_time),0)/1000)::double precision,
    count(*) FILTER (WHERE mean_exec_time>500) FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())';
END $$;
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['monitoring.ai_queue()','monitoring.ai_spend()','monitoring.email_outbox()','monitoring.media_deletion()','monitoring.content_queue()','monitoring.accounts()','monitoring.db_activity()','monitoring.statements()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO rootnest_monitoring',f);
  END LOOP;
END $$;

-- Grafana's product dashboards read the pseudonymous events directly.
GRANT SELECT ON analytics_event TO rootnest_monitoring;
CREATE POLICY analytics_event_monitoring_read ON analytics_event FOR SELECT TO rootnest_monitoring USING(true);
