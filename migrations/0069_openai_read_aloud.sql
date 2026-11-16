-- Read-aloud with OpenAI (16 November 2026). gpt-realtime-2.1-mini reads the script, with ElevenLabs audio tags
-- removed first. The voice can be chosen on the AI pilot's Models tab, a reading that strays from the script is
-- flagged for an admin to listen to, and every generation counts toward the month's AI budget, including audio that
-- is later replaced.
ALTER TABLE lesson_narration ADD COLUMN audio_mismatch boolean NOT NULL DEFAULT false;
ALTER TABLE ai_pilot_control ADD COLUMN voice_name text CHECK(voice_name ~ '^[a-z]{2,40}$');

CREATE TABLE read_aloud_charge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid REFERENCES lesson_revision(id) ON DELETE SET NULL,
  provider text NOT NULL,
  model text NOT NULL,
  voice text,
  cost_usd numeric(10,6) NOT NULL CHECK(cost_usd>=0),
  created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX read_aloud_charge_month ON read_aloud_charge(provider,created_at);
ALTER TABLE read_aloud_charge ENABLE ROW LEVEL SECURITY;
-- Only administrators make audio, so only they record and read its cost.
CREATE POLICY read_aloud_charge_add ON read_aloud_charge FOR INSERT TO entrello_content WITH CHECK((SELECT app_is_admin()) AND created_by=app_actor());
CREATE POLICY read_aloud_charge_read ON read_aloud_charge FOR SELECT TO entrello_content USING((SELECT app_is_admin()));
GRANT SELECT,INSERT ON read_aloud_charge TO entrello_content;

-- This month's AI spend across lessons, paths, blog drafts and read-aloud audio.
CREATE OR REPLACE FUNCTION ai_month_spend(for_provider text) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT CASE WHEN app_can_review() THEN
    (SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0) FROM generation_attempt WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
   +(SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0) FROM blog_ai_draft WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
   +(SELECT coalesce(sum(cost_usd),0) FROM read_aloud_charge WHERE provider=for_provider AND created_at>=date_trunc('month',now()))
  END
$$;
REVOKE ALL ON FUNCTION ai_month_spend(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_month_spend(text) TO entrello_content;
