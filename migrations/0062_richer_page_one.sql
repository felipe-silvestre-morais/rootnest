-- The path planner now writes each lesson's page 1 as full teaching points: a true fact, a named example and why it
-- matters, plus the key words. That needs more room than the short headings it wrote before.
ALTER TABLE path_planned_lesson DROP CONSTRAINT path_planned_lesson_page_one_check;
ALTER TABLE path_planned_lesson ADD CONSTRAINT path_planned_lesson_page_one_check CHECK(char_length(page_one)<=3000);
