-- Path tags, versioned with each revision like lesson tags. At least one is needed
-- to publish or share a path. Shared parent paths skip editorial review, so their
-- tags go through the same text check as the rest of the path.
ALTER TABLE path_revision ADD COLUMN tags jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(tags)='array' AND jsonb_array_length(tags)<=10);

-- Existing paths: the subject, then the tags most used by their lessons.
ALTER TABLE path_revision DISABLE TRIGGER USER;
UPDATE path_revision r SET tags=d.tags FROM (
 SELECT x.id,jsonb_agg(x.tag ORDER BY x.rank) AS tags FROM (
  SELECT y.id,y.tag,row_number() OVER (PARTITION BY y.id ORDER BY y.priority,y.uses DESC,y.tag) AS rank FROM (
   SELECT DISTINCT ON (c.id,c.tag) c.id,c.tag,c.priority,c.uses FROM (
    SELECT r.id,lower(s.name) AS tag,1 AS priority,0::bigint AS uses FROM path_revision r JOIN learning_path p ON p.id=r.path_id JOIN subject s ON s.id=p.subject_id
    UNION ALL
    SELECT i.path_revision_id,t.tag,2,count(*) FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id CROSS JOIN LATERAL jsonb_array_elements_text(l.tags) AS t(tag) GROUP BY i.path_revision_id,t.tag
   ) c ORDER BY c.id,c.tag,c.priority
  ) y
 ) x WHERE x.rank<=6 GROUP BY x.id
) d WHERE d.id=r.id;
ALTER TABLE path_revision ENABLE TRIGGER USER;

CREATE OR REPLACE FUNCTION path_text_flagged(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT review_text_flagged(title||' '||description||' '||goal||' '||(SELECT coalesce(string_agg(value,' '),'') FROM jsonb_array_elements_text(prerequisites))||' '||(SELECT coalesce(string_agg(value,' '),'') FROM jsonb_array_elements_text(tags))) FROM path_revision WHERE id=target
$$;
