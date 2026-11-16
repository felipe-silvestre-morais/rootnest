-- AI-first learning paths: one call plans the lessons; each planned lesson is generated later with the lesson flow.
ALTER TABLE ai_pilot_control ADD COLUMN path_template text CHECK(char_length(path_template)<=4000);
ALTER TABLE generation_request ADD COLUMN kind text NOT NULL DEFAULT 'lesson' CHECK(kind IN ('lesson','path'));
ALTER TABLE generation_request ADD COLUMN path_revision_id uuid REFERENCES path_revision(id) ON DELETE SET NULL;
ALTER TABLE generation_attempt DROP CONSTRAINT generation_attempt_stage_check;
ALTER TABLE generation_attempt ADD CONSTRAINT generation_attempt_stage_check CHECK(stage IN ('input_moderation','plan','plan_moderation','page_image','image_moderation','image_review','lesson_details','details_moderation','path_outline','outline_moderation'));

-- A lesson a path still needs. It belongs to the path, not a revision, and goes once its lesson is added.
CREATE TABLE path_planned_lesson (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path_id uuid NOT NULL REFERENCES learning_path(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK(position>0),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL DEFAULT '' CHECK(length(description)<=1200),
  topic_id uuid REFERENCES topic(id) ON DELETE SET NULL,
  request_id uuid REFERENCES generation_request(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX path_planned_lesson_path ON path_planned_lesson(path_id,position);
ALTER TABLE path_planned_lesson ENABLE ROW LEVEL SECURITY;
-- Reviewers see them so a path with planned lessons is never published; only admins change them.
CREATE POLICY path_planned_lesson_read ON path_planned_lesson FOR SELECT TO entrello_content USING(app_can_review());
CREATE POLICY path_planned_lesson_write ON path_planned_lesson FOR ALL TO entrello_content USING(app_is_admin()) WITH CHECK(app_is_admin());
GRANT SELECT,INSERT,UPDATE,DELETE ON path_planned_lesson TO entrello_content;
