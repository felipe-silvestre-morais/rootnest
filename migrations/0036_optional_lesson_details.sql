-- Page descriptions and learning goals are optional, so a lesson can be published without them.
ALTER TABLE lesson_page DROP CONSTRAINT lesson_page_representation;
ALTER TABLE lesson_page ADD CONSTRAINT lesson_page_representation CHECK(
  (asset_id IS NOT NULL AND content='{}'::jsonb)
  OR (asset_id IS NULL AND content ? 'blocks' AND coalesce(jsonb_typeof(content->'blocks')='array',false))
);
DO $$
DECLARE definition text;updated text;
BEGIN
  definition:=pg_get_functiondef('guard_editorial_transition'::regproc);
  updated:=replace(definition,' OR btrim(p.alt_text)=''''))',' ))');
  updated:=regexp_replace(updated,'\s+OR jsonb_array_length\(NEW\.objectives\)=0 THEN',' THEN');
  updated:=replace(updated,'Only complete image pages with descriptions and learning goals can be approved','Only complete image pages can be approved');
  IF updated=definition THEN RAISE EXCEPTION 'guard_editorial_transition did not change'; END IF;
  EXECUTE updated;
END $$;

-- General is the starting subject when creating a lesson.
INSERT INTO subject(id,name,description) SELECT 'general','General','Lessons that bring many ideas together.' WHERE NOT EXISTS(SELECT FROM subject WHERE name='General');
INSERT INTO topic(subject_id,slug,title) SELECT s.id,'general-knowledge','General knowledge' FROM subject s WHERE s.name='General' AND NOT EXISTS(SELECT FROM topic t WHERE t.subject_id=s.id);
