-- Explore order (4 November 2026): "Popular this week" needs recent saves and downloads. Saves carry
-- saved_at already; downloads only had running totals, so each day now gets its own count as well.
CREATE TABLE lesson_stat_day (
 lesson_id uuid NOT NULL REFERENCES lesson(id) ON DELETE CASCADE,
 day date NOT NULL,
 downloads integer NOT NULL DEFAULT 0 CHECK(downloads>=0),
 PRIMARY KEY(lesson_id,day)
);
ALTER TABLE lesson_stat_day ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION record_lesson_stat(revision uuid,kind text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE target uuid;
BEGIN
 SELECT lesson_id INTO target FROM lesson_revision WHERE id=revision AND status='approved';
 IF target IS NULL OR kind NOT IN ('download','print') THEN RETURN; END IF;
 INSERT INTO lesson_stat(lesson_id,downloads,prints) VALUES(target,(kind='download')::int,(kind='print')::int)
 ON CONFLICT(lesson_id) DO UPDATE SET downloads=lesson_stat.downloads+EXCLUDED.downloads,prints=lesson_stat.prints+EXCLUDED.prints;
 IF kind='download' THEN
  INSERT INTO lesson_stat_day(lesson_id,day,downloads) VALUES(target,current_date,1)
  ON CONFLICT(lesson_id,day) DO UPDATE SET downloads=lesson_stat_day.downloads+1;
 END IF;
END $$;

-- Totals only, never who saved or downloaded: saves and downloads since `since`, per public lesson or path.
CREATE FUNCTION recent_lesson_activity(since timestamptz) RETURNS TABLE(lesson_id uuid,activity bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT a.lesson_id,sum(a.n)::bigint FROM (
  SELECT b.lesson_id,count(*) AS n FROM saved_lesson b WHERE b.saved_at>=since GROUP BY b.lesson_id
  UNION ALL SELECT d.lesson_id,sum(d.downloads) FROM lesson_stat_day d WHERE d.day>=since::date GROUP BY d.lesson_id
 ) a WHERE can_read_lesson(a.lesson_id) GROUP BY a.lesson_id
$$;
CREATE FUNCTION recent_path_activity(since timestamptz) RETURNS TABLE(path_id uuid,activity bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT b.path_id,count(*)::bigint FROM saved_path b WHERE b.saved_at>=since GROUP BY b.path_id
$$;
REVOKE ALL ON FUNCTION recent_lesson_activity(timestamptz),recent_path_activity(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION recent_lesson_activity(timestamptz),recent_path_activity(timestamptz) TO entrello_content;
