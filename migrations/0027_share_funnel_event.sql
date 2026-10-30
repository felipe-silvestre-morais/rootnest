-- Count shared parent paths in the anonymous daily totals.
ALTER TABLE funnel_daily DROP CONSTRAINT funnel_daily_event_check;
ALTER TABLE funnel_daily ADD CONSTRAINT funnel_daily_event_check CHECK(event IN ('explore_view','search','lesson_view','path_view','download','save','sign_up','rating','report','path_create','plan_add','path_share'));
