-- The admin-edited text merged with each lesson request. Null means the built-in default.
ALTER TABLE ai_pilot_control ADD COLUMN prompt_template text CHECK(char_length(prompt_template)<=4000);
