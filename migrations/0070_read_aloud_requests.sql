-- Read-aloud audio as AI pilot requests (16 November 2026). Each "Generate audio" becomes a request of kind
-- read_aloud with one traced call, so it shows on the AI pilot with its text, transcript, tokens, cost and time,
-- and counts toward the month's spend through the calls like every other request. The audio is made in the web
-- request, never by the worker, so the worker's claim skips it. read_aloud_charge is folded in and removed.
ALTER TABLE generation_request DROP CONSTRAINT generation_request_kind_check;
ALTER TABLE generation_request ADD CONSTRAINT generation_request_kind_check CHECK(kind IN ('lesson','path','upload','page_edit','details_refresh','path_cover','read_aloud'));
ALTER TABLE generation_attempt DROP CONSTRAINT generation_attempt_stage_check;
ALTER TABLE generation_attempt ADD CONSTRAINT generation_attempt_stage_check CHECK(stage IN ('input_moderation','plan','plan_moderation','page_image','image_moderation','image_review','lesson_details','details_moderation','path_outline','outline_moderation','page_edit','cover_image','read_aloud'));
ALTER TABLE generation_request ADD COLUMN voice_model text CHECK(char_length(voice_model)<=100),
  ADD COLUMN voice_name text CHECK(voice_name ~ '^[a-z]{2,40}$');
CREATE INDEX generation_request_read_aloud ON generation_request((input->>'revisionId')) WHERE kind='read_aloud';

CREATE OR REPLACE FUNCTION claim_generation_request() RETURNS TABLE(id uuid,owner_id text) LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  UPDATE generation_request g SET status='running',locked_until=now()+interval '15 minutes',started_at=coalesce(g.started_at,now())
  WHERE g.id=(SELECT r.id FROM generation_request r WHERE (r.status='queued' OR r.status='running' AND r.locked_until<now()) AND r.owner_id IS NOT NULL AND r.kind<>'read_aloud'
    AND NOT (SELECT paused FROM ai_pilot_control) ORDER BY r.created_at FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING g.id,g.owner_id
$$;
REVOKE ALL ON FUNCTION claim_generation_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_generation_request() TO entrello_content;

-- Audio made before this change: one finished request and one call each, with the lesson's topic and ages.
CREATE TEMP TABLE moved_charge ON COMMIT DROP AS
  SELECT c.*,gen_random_uuid() AS request_id,r.age_min,r.age_max,l.primary_topic_id
  FROM read_aloud_charge c LEFT JOIN lesson_revision r ON r.id=c.revision_id LEFT JOIN lesson l ON l.id=r.lesson_id;
INSERT INTO generation_request(id,owner_id,kind,status,input,provider,prompt_version,total_cost_usd,outcome,created_at,started_at,completed_at,voice_model,voice_name)
  SELECT request_id,created_by,'read_aloud','ready_for_review',
    jsonb_strip_nulls(jsonb_build_object('revisionId',revision_id,'topicId',primary_topic_id,'ageMin',age_min,'ageMax',age_max,'voice',voice)),
    CASE WHEN provider IN ('openai','fake') THEN provider ELSE 'openai' END,'read-aloud-1',cost_usd,'Audio ready. Made before requests were traced, so only its cost was kept.',created_at,created_at,created_at,model,voice
  FROM moved_charge;
INSERT INTO generation_attempt(request_id,stage,provider,model,prompt_version,parameters,estimated_usd,cost_usd,cost_basis,status,created_at,settled_at)
  SELECT request_id,'read_aloud',provider,model,'read-aloud-1',jsonb_strip_nulls(jsonb_build_object('voice',voice)),cost_usd,cost_usd,'reported','succeeded',created_at,created_at
  FROM moved_charge;

-- This month's AI spend across lessons, paths, read-aloud audio (all through their calls) and blog drafts.
CREATE OR REPLACE FUNCTION ai_month_spend(for_provider text) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT CASE WHEN app_can_review() THEN
    (SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0) FROM generation_attempt WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
   +(SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0) FROM blog_ai_draft WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
  END
$$;
REVOKE ALL ON FUNCTION ai_month_spend(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_month_spend(text) TO entrello_content;
DROP TABLE read_aloud_charge;
