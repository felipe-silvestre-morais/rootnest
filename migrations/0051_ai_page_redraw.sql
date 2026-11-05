-- Redraw one lesson page and refresh lesson details (5 November 2026). An admin asks for a change to a page; the
-- image model edits the current page, and the reviewer checks it once. A details refresh rewrites the lesson's text
-- from its current pages. Both share the queue, budget, pause switch and trace with the other kinds; the admin
-- chooses in Lesson Studio whether to use the result.
ALTER TABLE generation_request DROP CONSTRAINT generation_request_kind_check;
ALTER TABLE generation_request ADD CONSTRAINT generation_request_kind_check CHECK(kind IN ('lesson','path','upload','page_edit','details_refresh'));
ALTER TABLE generation_attempt DROP CONSTRAINT generation_attempt_stage_check;
ALTER TABLE generation_attempt ADD CONSTRAINT generation_attempt_stage_check CHECK(stage IN ('input_moderation','plan','plan_moderation','page_image','image_moderation','image_review','lesson_details','details_moderation','path_outline','outline_moderation','page_edit'));
-- What the admin did with the result, so Lesson Studio shows each one until it is used or set aside.
ALTER TABLE generation_request ADD COLUMN resolution text CHECK(resolution IN ('used','dismissed'));
-- Finds a lesson's redraws and refreshes from Lesson Studio.
CREATE INDEX generation_request_lesson_tools ON generation_request((input->>'revisionId')) WHERE kind IN ('page_edit','details_refresh');
