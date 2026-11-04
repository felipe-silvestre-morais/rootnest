-- A lesson has one teaching page, and optionally a second page with one activity drawn from its own template.
ALTER TABLE ai_pilot_control ADD COLUMN page_two_template text CHECK(char_length(page_two_template)<=4000);
-- The path planner decides each planned lesson's pages: what page 1 covers, and page 2's activity when there is one.
ALTER TABLE path_planned_lesson
  ADD COLUMN page_count integer NOT NULL DEFAULT 1 CHECK(page_count IN (1,2)),
  ADD COLUMN page_one text NOT NULL DEFAULT '' CHECK(char_length(page_one)<=1200),
  ADD COLUMN page_two_activity text CHECK(page_two_activity IN ('hands-on','quiz','draw','talk','match','sort','spot','sequence','fill-in','colour','count','hunt','make','act-out','measure')),
  ADD COLUMN page_two_idea text NOT NULL DEFAULT '' CHECK(char_length(page_two_idea)<=600),
  ADD CONSTRAINT path_planned_lesson_page_two CHECK((page_count=2)=(page_two_activity IS NOT NULL));
