-- The blog shows who wrote each post, and staff can ask AI to draft a post from a prompt.

-- The author's account name, for a published post (or any post, for staff). Nothing else about the account is shared.
CREATE FUNCTION blog_author_name(post uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT nullif(btrim(u.name),'') FROM blog_post b JOIN auth_user u ON u.id=b.author_id
  WHERE b.id=post AND (b.status='published' OR app_can_review())
$$;
REVOKE ALL ON FUNCTION blog_author_name(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION blog_author_name(uuid) TO rootnest_content;

-- One AI call that drafted a post. Its cost counts towards the AI pilot's monthly budget.
CREATE TABLE blog_ai_draft (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  prompt text NOT NULL CHECK(char_length(prompt) BETWEEN 1 AND 2000),
  provider text NOT NULL,
  model text NOT NULL,
  status text NOT NULL DEFAULT 'started' CHECK(status IN ('started','succeeded','failed','uncertain')),
  estimated_usd numeric(12,6) NOT NULL CHECK(estimated_usd>=0),
  cost_usd numeric(12,6) CHECK(cost_usd>=0),
  input_tokens integer NOT NULL DEFAULT 0 CHECK(input_tokens>=0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK(output_tokens>=0),
  provider_request_id text,
  error text NOT NULL DEFAULT '' CHECK(char_length(error)<=1000),
  latency_ms integer CHECK(latency_ms>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
CREATE INDEX blog_ai_draft_month ON blog_ai_draft(provider,created_at);
CREATE INDEX blog_ai_draft_author ON blog_ai_draft(author_id,created_at);
ALTER TABLE blog_ai_draft ENABLE ROW LEVEL SECURITY;
CREATE POLICY blog_ai_draft_add ON blog_ai_draft FOR INSERT TO rootnest_content WITH CHECK((SELECT app_can_review()) AND author_id=app_actor());
CREATE POLICY blog_ai_draft_read ON blog_ai_draft FOR SELECT TO rootnest_content USING(author_id=app_actor() OR (SELECT app_is_admin()));
CREATE POLICY blog_ai_draft_settle ON blog_ai_draft FOR UPDATE TO rootnest_content USING(author_id=app_actor() AND (SELECT app_can_review())) WITH CHECK(author_id=app_actor());
GRANT SELECT,INSERT,UPDATE ON blog_ai_draft TO rootnest_content;

-- This month's AI spend across lessons, paths and blog drafts. Staff need it to stay inside the budget.
CREATE FUNCTION ai_month_spend(for_provider text) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT CASE WHEN app_can_review() THEN
    (SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0) FROM generation_attempt WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
   +(SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0) FROM blog_ai_draft WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
  END
$$;
REVOKE ALL ON FUNCTION ai_month_spend(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_month_spend(text) TO rootnest_content;

-- Whether the AI pilot is paused and which text model admins chose, for the blog's AI writer.
CREATE FUNCTION blog_ai_control() RETURNS TABLE(paused boolean,text_model text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT c.paused,c.text_model FROM ai_pilot_control c WHERE app_can_review()
$$;
REVOKE ALL ON FUNCTION blog_ai_control() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION blog_ai_control() TO rootnest_content;
