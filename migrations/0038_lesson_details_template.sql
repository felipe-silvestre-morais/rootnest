-- AI lessons are drawn first, then a second call reads the pages and writes the lesson details.
ALTER TABLE ai_pilot_control ADD COLUMN details_template text CHECK(char_length(details_template)<=4000);
ALTER TABLE generation_attempt DROP CONSTRAINT generation_attempt_stage_check;
ALTER TABLE generation_attempt ADD CONSTRAINT generation_attempt_stage_check CHECK(stage IN ('input_moderation','plan','plan_moderation','page_image','image_moderation','image_review','lesson_details','details_moderation'));
-- Page descriptions now run to 40–90 words.
ALTER TABLE lesson_page DROP CONSTRAINT lesson_page_alt_text_check;
ALTER TABLE lesson_page ADD CONSTRAINT lesson_page_alt_text_check CHECK(length(alt_text)<=600);
