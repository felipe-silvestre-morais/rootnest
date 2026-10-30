ALTER TABLE path_revision ADD COLUMN goal text NOT NULL DEFAULT '' CHECK(length(goal)<=1200);
ALTER TABLE path_revision ADD COLUMN prerequisites jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(prerequisites)='array');
ALTER TABLE path_revision ADD COLUMN edit_version integer NOT NULL DEFAULT 0 CHECK(edit_version>=0);
CREATE TABLE saved_lesson (
 user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
 lesson_id uuid NOT NULL REFERENCES lesson(id) ON DELETE CASCADE,
 revision_id uuid NOT NULL,
 title text NOT NULL,
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,lesson_id),
 FOREIGN KEY(revision_id,lesson_id) REFERENCES lesson_revision(id,lesson_id) ON DELETE CASCADE
);
ALTER TABLE path_revision ADD CONSTRAINT path_revision_identity UNIQUE(id,path_id);
CREATE TABLE saved_path (
 user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
 path_id uuid NOT NULL REFERENCES learning_path(id) ON DELETE CASCADE,
 revision_id uuid NOT NULL,
 title text NOT NULL,
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,path_id),
 FOREIGN KEY(revision_id,path_id) REFERENCES path_revision(id,path_id) ON DELETE CASCADE
);
CREATE INDEX saved_lesson_revision ON saved_lesson(revision_id);
CREATE INDEX saved_path_revision ON saved_path(revision_id);

CREATE FUNCTION saved_path_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM saved_path b JOIN path_revision r ON r.id=b.revision_id WHERE b.user_id=app_actor() AND r.id=target AND r.status='approved')
$$;
CREATE FUNCTION saved_lesson_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision r WHERE r.id=target AND r.status='approved' AND
  (EXISTS(SELECT FROM saved_lesson b WHERE b.user_id=app_actor() AND b.revision_id=r.id)
   OR EXISTS(SELECT FROM saved_path b JOIN path_revision p ON p.id=b.revision_id JOIN path_item i ON i.path_revision_id=p.id
     WHERE b.user_id=app_actor() AND p.status='approved' AND i.lesson_revision_id=r.id)))
$$;
CREATE OR REPLACE FUNCTION can_read_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR app_can_review() OR (visibility='public' AND status='approved') OR saved_lesson_access(id)))
$$;
CREATE OR REPLACE FUNCTION can_read_lesson(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT owns_lesson(target) OR app_can_review() OR EXISTS(SELECT FROM lesson_revision WHERE lesson_id=target AND ((visibility='public' AND status='approved') OR saved_lesson_access(id)))
$$;
CREATE OR REPLACE FUNCTION can_read_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND (owns_path(r.path_id) OR app_can_review() OR saved_path_access(id) OR (r.visibility='public' AND r.status='approved' AND NOT EXISTS(
 SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')))))
$$;
CREATE FUNCTION guard_bookmark() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE label text;
BEGIN
 IF NEW.user_id IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Save only to your library' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='saved_lesson' THEN
   SELECT title INTO label FROM lesson_revision WHERE id=NEW.revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND visibility='public' FOR SHARE;
 ELSE
   SELECT title INTO label FROM path_revision r WHERE id=NEW.revision_id AND path_id=NEW.path_id AND status='approved' AND visibility='public'
   AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')) FOR SHARE;
 END IF;
 IF label IS NULL THEN RAISE EXCEPTION 'Only published resources may be saved' USING ERRCODE='23514'; END IF;
 NEW.title=label;RETURN NEW;
END $$;
CREATE TRIGGER bookmark_lesson BEFORE INSERT OR UPDATE ON saved_lesson FOR EACH ROW EXECUTE FUNCTION guard_bookmark();
CREATE TRIGGER bookmark_path BEFORE INSERT OR UPDATE ON saved_path FOR EACH ROW EXECUTE FUNCTION guard_bookmark();
ALTER TABLE saved_lesson ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_path ENABLE ROW LEVEL SECURITY;
CREATE POLICY saved_lesson_own ON saved_lesson FOR ALL TO rootnest_content USING(user_id=app_actor()) WITH CHECK(user_id=app_actor());
CREATE POLICY saved_path_own ON saved_path FOR ALL TO rootnest_content USING(user_id=app_actor()) WITH CHECK(user_id=app_actor());
GRANT SELECT,INSERT,UPDATE,DELETE ON saved_lesson,saved_path TO rootnest_content;
-- Retired sources are needed only by the existing, authorised watermarked renderer.
DROP POLICY media_read ON media_asset;
CREATE POLICY media_read ON media_asset FOR SELECT TO rootnest_content USING(owner_id=app_actor() OR app_can_review() OR (state='ready' AND (asset_is_public(id) OR EXISTS(SELECT FROM revision_asset a WHERE a.asset_id=media_asset.id AND saved_lesson_access(a.revision_id)))));

CREATE TABLE path_event (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 path_id uuid REFERENCES learning_path(id) ON DELETE SET NULL,
 revision_id uuid REFERENCES path_revision(id) ON DELETE SET NULL,
 actor_id text REFERENCES auth_user(id) ON DELETE SET NULL,
 action text NOT NULL,reason text NOT NULL DEFAULT '',checklist jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE path_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY path_event_read ON path_event FOR SELECT TO rootnest_content USING(app_can_review() OR owns_path(path_id));
GRANT SELECT ON path_event TO rootnest_content;
CREATE FUNCTION guard_path_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Path history is append-only' USING ERRCODE='42501'; END IF;
 IF (to_jsonb(NEW)-'path_id'-'revision_id'-'actor_id') IS DISTINCT FROM (to_jsonb(OLD)-'path_id'-'revision_id'-'actor_id')
 OR (NEW.path_id IS NOT NULL AND NEW.path_id IS DISTINCT FROM OLD.path_id)
 OR (NEW.revision_id IS NOT NULL AND NEW.revision_id IS DISTINCT FROM OLD.revision_id)
 OR (NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM OLD.actor_id) THEN RAISE EXCEPTION 'Path history is append-only' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER path_history_immutable BEFORE UPDATE OR DELETE ON path_event FOR EACH ROW EXECUTE FUNCTION guard_path_event();
CREATE FUNCTION guard_curated_path() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE note jsonb=coalesce(nullif(current_setting('rootnest.path_decision',true),'')::jsonb,'{}'); reason text; n integer;
BEGIN
 reason=btrim(coalesce(note->>'reason',''));
 IF NEW.status IS DISTINCT FROM OLD.status OR NEW.visibility IS DISTINCT FROM OLD.visibility THEN
  IF NOT app_can_review() THEN RAISE EXCEPTION 'Only reviewers decide path publication' USING ERRCODE='42501'; END IF;
  IF NEW.status='approved' AND (OLD.status IN ('draft','withdrawn') OR NEW.visibility='public') THEN
   IF note->>'action' IS DISTINCT FROM 'publish' OR note->'checklist'->>'sequence' IS DISTINCT FROM 'true' OR note->'checklist'->>'ageFit' IS DISTINCT FROM 'true' OR note->'checklist'->>'goal' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Confirm the path review checklist' USING ERRCODE='23514'; END IF;
   IF OLD.status='withdrawn' AND (NOT app_is_admin() OR reason='') THEN RAISE EXCEPTION 'Reinstatement needs an admin and reason' USING ERRCODE='42501'; END IF;
   IF btrim(NEW.goal)='' THEN RAISE EXCEPTION 'Add a path learning goal' USING ERRCODE='23514'; END IF;
   PERFORM l.id FROM lesson_revision l JOIN path_item i ON i.lesson_revision_id=l.id WHERE i.path_revision_id=NEW.id ORDER BY l.id FOR SHARE OF l;
   SELECT count(*) INTO n FROM path_item WHERE path_revision_id=NEW.id;
   IF n NOT BETWEEN 1 AND 30 OR EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=NEW.id AND (l.status<>'approved' OR l.visibility<>'public' OR l.age_min>NEW.age_min OR l.age_max<NEW.age_max)) THEN RAISE EXCEPTION 'All lessons must be published and fit the path age range' USING ERRCODE='23514'; END IF;
  ELSIF OLD.status='approved' AND NEW.status='withdrawn' OR OLD.status='approved' AND NEW.status='approved' AND NEW.visibility='private' THEN
   IF reason='' THEN RAISE EXCEPTION 'Add a reason' USING ERRCODE='23514'; END IF;
  ELSE RAISE EXCEPTION 'This path transition is not allowed' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER curated_path_transition BEFORE UPDATE ON path_revision FOR EACH ROW EXECUTE FUNCTION guard_curated_path();
CREATE FUNCTION record_path_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE note jsonb=coalesce(nullif(current_setting('rootnest.path_decision',true),'')::jsonb,'{}');
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status OR NEW.visibility IS DISTINCT FROM OLD.visibility THEN
  INSERT INTO path_event(path_id,revision_id,actor_id,action,reason,checklist) VALUES(NEW.path_id,NEW.id,app_actor(),coalesce(note->>'action','unknown'),coalesce(note->>'reason',''),coalesce(note->'checklist','{}'));
 END IF;RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION record_path_decision() FROM PUBLIC;
CREATE TRIGGER path_decision_history AFTER UPDATE ON path_revision FOR EACH ROW EXECUTE FUNCTION record_path_decision();

CREATE OR REPLACE FUNCTION erase_parent_private_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM set_config('rootnest.erasing_user',OLD.id,true);
 DELETE FROM path_revision r WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id) AND visibility='private' AND NOT EXISTS(SELECT FROM saved_path b WHERE b.revision_id=r.id);
 DELETE FROM learning_path WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM path_revision WHERE path_id=learning_path.id);
 DELETE FROM lesson_revision r WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_lesson b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM path_item i WHERE i.lesson_revision_id=r.id);
 DELETE FROM lesson WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM lesson_revision WHERE lesson_id=lesson.id);
 DELETE FROM auth_verification WHERE value=OLD.id OR identifier=OLD.email;
 PERFORM set_config('rootnest.erasing_user','',true);RETURN OLD;
END $$;
