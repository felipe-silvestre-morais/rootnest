-- Admin-only AI pilot: requests with checkpoints, and a trace of every provider call.
CREATE TABLE generation_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','ready_for_review','blocked','failed','budget_stopped','paused')),
  input jsonb NOT NULL CHECK(jsonb_typeof(input)='object'),
  checkpoint jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(checkpoint)='object'),
  provider text NOT NULL CHECK(provider IN ('openai','fake')),
  prompt_version text NOT NULL,
  revision_id uuid REFERENCES lesson_revision(id) ON DELETE SET NULL,
  total_cost_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK(total_cost_usd>=0),
  outcome text NOT NULL DEFAULT '' CHECK(length(outcome)<=2000),
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  evaluation_rating smallint CHECK(evaluation_rating BETWEEN 1 AND 5),
  evaluation_usable boolean,
  evaluation_notes text NOT NULL DEFAULT '' CHECK(length(evaluation_notes)<=2000),
  evaluated_at timestamptz
);
CREATE INDEX generation_request_queue ON generation_request(created_at) WHERE status IN ('queued','running');
CREATE INDEX generation_request_revision ON generation_request(revision_id);

CREATE TABLE generation_attempt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES generation_request(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK(stage IN ('input_moderation','plan','plan_moderation','page_image','image_moderation','image_review')),
  page_number smallint CHECK(page_number IN (1,2)),
  iteration smallint NOT NULL DEFAULT 1 CHECK(iteration BETWEEN 1 AND 10),
  try_number smallint NOT NULL DEFAULT 1 CHECK(try_number BETWEEN 1 AND 5),
  provider text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  system_prompt text NOT NULL DEFAULT '',
  user_prompt text NOT NULL DEFAULT '',
  parameters jsonb NOT NULL DEFAULT '{}',
  response jsonb,
  asset_id uuid REFERENCES media_asset(id) ON DELETE SET NULL,
  provider_request_id text,
  text_input_tokens integer NOT NULL DEFAULT 0 CHECK(text_input_tokens>=0),
  cached_input_tokens integer NOT NULL DEFAULT 0 CHECK(cached_input_tokens>=0),
  image_input_tokens integer NOT NULL DEFAULT 0 CHECK(image_input_tokens>=0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK(output_tokens>=0),
  image_output_tokens integer NOT NULL DEFAULT 0 CHECK(image_output_tokens>=0),
  reasoning_tokens integer NOT NULL DEFAULT 0 CHECK(reasoning_tokens>=0),
  estimated_usd numeric(12,6) NOT NULL CHECK(estimated_usd>=0),
  cost_usd numeric(12,6) CHECK(cost_usd>=0),
  cost_basis text NOT NULL DEFAULT 'pending' CHECK(cost_basis IN ('pending','reported','estimated','none')),
  status text NOT NULL DEFAULT 'started' CHECK(status IN ('started','succeeded','failed','uncertain')),
  error text NOT NULL DEFAULT '' CHECK(length(error)<=1000),
  latency_ms integer CHECK(latency_ms>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
CREATE INDEX generation_attempt_request ON generation_attempt(request_id,created_at);
CREATE INDEX generation_attempt_month ON generation_attempt(provider,created_at);

-- Operational kill switch, independent of deployment configuration.
CREATE TABLE ai_pilot_control (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  paused boolean NOT NULL DEFAULT false,
  updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO ai_pilot_control(id) VALUES(true);

-- The worker claims across admins; it then acts as the request owner for everything else.
CREATE FUNCTION claim_generation_request() RETURNS TABLE(id uuid,owner_id text) LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  UPDATE generation_request g SET status='running',locked_until=now()+interval '15 minutes',started_at=coalesce(g.started_at,now())
  WHERE g.id=(SELECT r.id FROM generation_request r WHERE (r.status='queued' OR r.status='running' AND r.locked_until<now()) AND r.owner_id IS NOT NULL
    AND NOT (SELECT paused FROM ai_pilot_control) ORDER BY r.created_at FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING g.id,g.owner_id
$$;
REVOKE ALL ON FUNCTION claim_generation_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_generation_request() TO rootnest_content;

ALTER TABLE generation_request ENABLE ROW LEVEL SECURITY;
CREATE POLICY generation_request_admin ON generation_request FOR ALL TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
ALTER TABLE generation_attempt ENABLE ROW LEVEL SECURITY;
CREATE POLICY generation_attempt_admin ON generation_attempt FOR ALL TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
ALTER TABLE ai_pilot_control ENABLE ROW LEVEL SECURITY;
CREATE POLICY ai_pilot_control_admin ON ai_pilot_control FOR ALL TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
GRANT SELECT,INSERT,UPDATE ON generation_request,generation_attempt TO rootnest_content;
GRANT SELECT,UPDATE ON ai_pilot_control TO rootnest_content;
