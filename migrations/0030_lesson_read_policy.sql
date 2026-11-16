-- Fix for 0029: an inserted lesson is not yet visible to lookup functions when
-- RETURNING checks the read policy, so the policy also checks the row's own columns.
DROP POLICY lesson_read ON lesson;
CREATE POLICY lesson_read ON lesson FOR SELECT TO entrello_content USING(owner_id=app_actor() OR (app_can_review() AND NOT contributed) OR can_read_lesson(id));
