ALTER TABLE lesson_page ADD CONSTRAINT lesson_page_structured_blocks
  CHECK(content ? 'blocks' AND coalesce(jsonb_typeof(content->'blocks')='array',false));

CREATE OR REPLACE FUNCTION guard_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='lesson' THEN
    IF NEW.origin='platform' AND (TG_OP='INSERT' OR OLD.origin IS DISTINCT FROM NEW.origin) AND NOT app_is_admin() THEN
      RAISE EXCEPTION 'Platform attribution is administrator-managed' USING ERRCODE='42501';
    END IF;
    IF TG_OP='UPDATE' AND NEW.primary_topic_id<>OLD.primary_topic_id AND EXISTS(SELECT FROM lesson_revision WHERE lesson_id=OLD.id AND approved_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
    END IF;
  ELSIF TG_OP='UPDATE' AND NEW.subject_id<>OLD.subject_id AND EXISTS(SELECT FROM path_revision WHERE path_id=OLD.id AND approved_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
