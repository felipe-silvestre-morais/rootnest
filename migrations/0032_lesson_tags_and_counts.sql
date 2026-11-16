-- Lesson tags (versioned with each revision, 1–10 required at submission) and
-- anonymous per-lesson print and download totals.
ALTER TABLE lesson_revision ADD COLUMN tags jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(tags)='array' AND jsonb_array_length(tags)<=10);

-- Existing lessons: subject, topic, activity, age stage, then meaningful title words.
ALTER TABLE lesson_revision DISABLE TRIGGER USER;
UPDATE lesson_revision r SET tags=d.tags FROM (
 SELECT x.id,jsonb_agg(x.tag ORDER BY x.rank) AS tags FROM (
  SELECT y.id,y.tag,row_number() OVER (PARTITION BY y.id ORDER BY y.priority,y.ord) AS rank FROM (
   SELECT DISTINCT ON (c.id,c.tag) c.id,c.tag,c.priority,c.ord FROM (
    SELECT r.id,lower(s.name) AS tag,1 AS priority,0::bigint AS ord FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
    UNION ALL
    SELECT r.id,part,2,o FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id CROSS JOIN LATERAL regexp_split_to_table(lower(t.title),'\s*,\s*|\s+and\s+') WITH ORDINALITY AS p(part,o) WHERE part ~ '^[[:alnum:]][[:alnum:] -]+$' AND length(part)<=40
    UNION ALL
    SELECT id,activity_type,3,0 FROM lesson_revision WHERE activity_type<>'explain-practise'
    UNION ALL
    SELECT id,'early years',4,0 FROM lesson_revision WHERE age_min<=5
    UNION ALL
    SELECT id,'older children',4,1 FROM lesson_revision WHERE age_max>=10
    UNION ALL
    SELECT r.id,w,5,o FROM lesson_revision r CROSS JOIN LATERAL regexp_split_to_table(lower(r.title),'[^[:alpha:]]+') WITH ORDINALITY AS q(w,o)
     WHERE length(w)>=5 AND w NOT IN ('about','after','around','their','there','these','those','first','little','makers','making','using','where','which','while','with','your','what','when','every','other','under','great','start','starts','steps')
   ) c ORDER BY c.id,c.tag,c.priority,c.ord
  ) y
 ) x WHERE x.rank<=10 GROUP BY x.id
) d WHERE d.id=r.id;
ALTER TABLE lesson_revision ENABLE TRIGGER USER;

CREATE TABLE lesson_stat (
 lesson_id uuid PRIMARY KEY REFERENCES lesson(id) ON DELETE CASCADE,
 downloads bigint NOT NULL DEFAULT 0 CHECK(downloads>=0),
 prints bigint NOT NULL DEFAULT 0 CHECK(prints>=0)
);
ALTER TABLE lesson_stat ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION record_lesson_stat(revision uuid,kind text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE target uuid;
BEGIN
 SELECT lesson_id INTO target FROM lesson_revision WHERE id=revision AND status='approved';
 IF target IS NULL OR kind NOT IN ('download','print') THEN RETURN; END IF;
 INSERT INTO lesson_stat(lesson_id,downloads,prints) VALUES(target,(kind='download')::int,(kind='print')::int)
 ON CONFLICT(lesson_id) DO UPDATE SET downloads=lesson_stat.downloads+EXCLUDED.downloads,prints=lesson_stat.prints+EXCLUDED.prints;
END $$;
-- Totals only: never who printed, downloaded or saved.
CREATE FUNCTION lesson_counts(target uuid) RETURNS TABLE(downloads bigint,prints bigint,saves bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT s.downloads FROM lesson_stat s WHERE s.lesson_id=target),0),coalesce((SELECT s.prints FROM lesson_stat s WHERE s.lesson_id=target),0),(SELECT count(*) FROM saved_lesson b WHERE b.lesson_id=target)
 WHERE can_read_lesson(target)
$$;
REVOKE ALL ON FUNCTION record_lesson_stat(uuid,text),lesson_counts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_lesson_stat(uuid,text),lesson_counts(uuid) TO entrello_content;
