-- Public catalogue: lesson time and type, full-text search and discovery indexes.
ALTER TABLE lesson_revision ADD COLUMN minutes smallint NOT NULL DEFAULT 15 CHECK(minutes BETWEEN 5 AND 120);
ALTER TABLE lesson_revision ADD COLUMN activity_type text NOT NULL DEFAULT 'explain-practise' CHECK(activity_type IN ('explain-practise','hands-on','puzzle','colouring','quiz'));

-- Weighted document for search. An expression index (not a generated column) keeps the
-- approval guard's whole-row comparison in BEFORE triggers valid.
CREATE FUNCTION lesson_search_document(title text,description text,objectives jsonb,guidance text) RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT setweight(to_tsvector('english'::regconfig,coalesce(title,'')),'A')
    || setweight(to_tsvector('english'::regconfig,coalesce(description,'')),'B')
    || setweight(jsonb_to_tsvector('english'::regconfig,coalesce(objectives,'[]'::jsonb),'["string"]'),'B')
    || setweight(to_tsvector('english'::regconfig,coalesce(guidance,'')),'C')
$$;
CREATE INDEX lesson_revision_search ON lesson_revision USING gin(lesson_search_document(title,description,objectives,parent_guidance)) WHERE status='approved' AND visibility='public';
CREATE INDEX lesson_revision_current ON lesson_revision(lesson_id,revision_number DESC) WHERE status='approved' AND visibility='public';
CREATE INDEX lesson_revision_ages ON lesson_revision(age_min,age_max) WHERE status='approved' AND visibility='public';
CREATE INDEX lesson_topic ON lesson(primary_topic_id);
