-- Read-aloud (4 November 2026): AI lessons carry a spoken script, written by the AI pilot to the child like a
-- friendly teacher, with ElevenLabs audio tags such as [excited] or [whispers]. An administrator edits it and turns it
-- into audio, which everyone who can open the lesson can play. It sits beside the revision, so the approved-lesson
-- guards stay as they are; audio_script is the exact text the audio was made from, so a changed script shows the
-- audio as out of date and families only hear audio that matches the script.
CREATE TABLE lesson_narration (
  revision_id uuid PRIMARY KEY REFERENCES lesson_revision(id) ON DELETE CASCADE,
  script text NOT NULL DEFAULT '' CHECK(length(script)<=5000),
  audio_key text UNIQUE CHECK(audio_key ~ '^audio/[0-9a-f-]+/[0-9a-f]+\.(mp3|wav)$'),
  audio_type text CHECK(audio_type IN ('audio/mpeg','audio/wav')),
  audio_script text,
  audio_bytes integer CHECK(audio_bytes BETWEEN 1 AND 52428800),
  audio_provider text,audio_model text,audio_voice text,
  audio_cost_usd numeric(10,4),
  audio_created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  audio_created_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((audio_key IS NULL)=(audio_script IS NULL) AND (audio_key IS NULL)=(audio_type IS NULL))
);
ALTER TABLE lesson_narration ENABLE ROW LEVEL SECURITY;
-- Anyone who can see the revision can read its script and play its audio; only administrators change them.
CREATE POLICY lesson_narration_read ON lesson_narration FOR SELECT TO entrello_content USING(EXISTS(SELECT FROM lesson_revision r WHERE r.id=revision_id));
CREATE POLICY lesson_narration_add ON lesson_narration FOR INSERT TO entrello_content WITH CHECK(app_is_admin());
CREATE POLICY lesson_narration_change ON lesson_narration FOR UPDATE TO entrello_content USING(app_is_admin()) WITH CHECK(app_is_admin());
CREATE POLICY lesson_narration_remove ON lesson_narration FOR DELETE TO entrello_content USING(app_is_admin());
GRANT SELECT,INSERT,UPDATE,DELETE ON lesson_narration TO entrello_content;
