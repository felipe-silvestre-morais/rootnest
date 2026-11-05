-- The safety rules sent with every AI call can be edited on the AI pilot page. Null uses Rootnest's default rules.
ALTER TABLE ai_pilot_control ADD COLUMN safety_rules text CHECK(char_length(safety_rules)<=4000);
