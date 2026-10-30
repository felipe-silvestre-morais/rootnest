-- Spec 15: privacy-conscious funnel totals. One counter per UTC day and event;
-- no account, address, browser or search text is ever stored.
CREATE TABLE funnel_daily (
 day date NOT NULL,
 event text NOT NULL CHECK(event IN ('explore_view','search','lesson_view','path_view','download','save','sign_up','rating','report')),
 total integer NOT NULL DEFAULT 0 CHECK(total>=0),
 PRIMARY KEY(day,event)
);
ALTER TABLE funnel_daily ENABLE ROW LEVEL SECURITY;
CREATE POLICY funnel_read ON funnel_daily FOR SELECT TO rootnest_content USING(app_can_review());
GRANT SELECT ON funnel_daily TO rootnest_content;
CREATE FUNCTION record_funnel_event(name text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 INSERT INTO funnel_daily(day,event,total) VALUES((now() AT TIME ZONE 'UTC')::date,name,1)
 ON CONFLICT(day,event) DO UPDATE SET total=funnel_daily.total+1
$$;
REVOKE ALL ON FUNCTION record_funnel_event(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_funnel_event(text) TO rootnest_content;
