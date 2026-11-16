-- Rendered derivatives (watermarked PDFs and A4 sheets) pinned to an exact lesson revision.
CREATE TABLE lesson_render (
  revision_id uuid NOT NULL REFERENCES lesson_revision(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('pdf','guide','page-1','page-2','preview-1','preview-2')),
  fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
  object_key text NOT NULL UNIQUE CHECK(object_key ~ '^renders/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|webp)$'),
  mime_type text NOT NULL CHECK(mime_type IN ('application/pdf','image/png','image/webp')),
  byte_size integer NOT NULL CHECK(byte_size BETWEEN 1 AND 52428800),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(revision_id,kind),
  CHECK(object_key LIKE 'renders/'||revision_id||'/%')
);

-- Replaced or deleted renders (including revision and account erasure cascades) leave durable deletion jobs.
CREATE FUNCTION queue_render_deletion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR NEW.object_key<>OLD.object_key THEN
   INSERT INTO media_deletion(object_key) VALUES(OLD.object_key) ON CONFLICT(object_key) DO UPDATE SET available_at=now();
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION queue_render_deletion() FROM PUBLIC;
CREATE TRIGGER queue_replaced_render AFTER UPDATE OR DELETE ON lesson_render FOR EACH ROW EXECUTE FUNCTION queue_render_deletion();

-- A reservation is a delayed deletion job written before the object, so a crash mid-write is reclaimed.
CREATE FUNCTION reserve_render_object(target uuid,key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT can_read_lesson_revision(target) THEN RAISE EXCEPTION 'Lesson is not available' USING ERRCODE='42501'; END IF;
 IF key !~ ('^renders/'||target||'/[0-9a-f-]{36}\.(pdf|png|webp)$') THEN RAISE EXCEPTION 'Invalid render key' USING ERRCODE='23514'; END IF;
 INSERT INTO media_deletion(object_key,available_at) VALUES(key,now()+interval '1 hour');
END $$;
CREATE FUNCTION record_lesson_render(target uuid,render_kind text,render_fingerprint text,key text,render_mime text,render_size integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT can_read_lesson_revision(target) THEN RAISE EXCEPTION 'Lesson is not available' USING ERRCODE='42501'; END IF;
 DELETE FROM media_deletion WHERE object_key=key;
 IF NOT FOUND THEN RAISE EXCEPTION 'Render object was not reserved' USING ERRCODE='23514'; END IF;
 INSERT INTO lesson_render(revision_id,kind,fingerprint,object_key,mime_type,byte_size) VALUES(target,render_kind,render_fingerprint,key,render_mime,render_size)
 ON CONFLICT(revision_id,kind) DO UPDATE SET fingerprint=EXCLUDED.fingerprint,object_key=EXCLUDED.object_key,mime_type=EXCLUDED.mime_type,byte_size=EXCLUDED.byte_size,created_at=now();
END $$;
REVOKE ALL ON FUNCTION reserve_render_object(uuid,text),record_lesson_render(uuid,text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reserve_render_object(uuid,text),record_lesson_render(uuid,text,text,text,text,integer) TO entrello_content;

ALTER TABLE lesson_render ENABLE ROW LEVEL SECURITY;
CREATE POLICY lesson_render_read ON lesson_render FOR SELECT TO entrello_content USING(can_read_lesson_revision(revision_id));
GRANT SELECT ON lesson_render TO entrello_content;
