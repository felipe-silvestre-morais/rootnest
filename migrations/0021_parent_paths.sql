-- Spec 16: private parent-made and adapted learning paths.
ALTER TABLE learning_path ADD COLUMN kind text NOT NULL DEFAULT 'curated' CHECK(kind IN ('curated','parent'));
ALTER TABLE learning_path ADD COLUMN adapted_from_path_id uuid REFERENCES learning_path(id) ON DELETE SET NULL;
ALTER TABLE learning_path ADD COLUMN adapted_from_revision_id uuid REFERENCES path_revision(id) ON DELETE SET NULL;
ALTER TABLE learning_path ADD COLUMN adapted_from_title text NOT NULL DEFAULT '' CHECK(length(adapted_from_title)<=180);
CREATE INDEX learning_path_parent_owner ON learning_path(owner_id) WHERE kind='parent';
ALTER TABLE path_revision ADD COLUMN sealed_at timestamptz;

CREATE FUNCTION path_is_curated(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM learning_path WHERE id=target AND kind='curated')
$$;
-- Only administrators curate. Any other content-role insert is a parent path;
-- kind and provenance never change afterwards (provenance may only be nulled).
CREATE FUNCTION guard_path_kind() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF current_user='rootnest_content' AND NOT app_is_admin() THEN NEW.kind='parent'; END IF;
  IF NEW.kind='curated' AND (NEW.adapted_from_path_id IS NOT NULL OR NEW.adapted_from_title<>'') THEN RAISE EXCEPTION 'Curated paths are not adaptations' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.kind IS DISTINCT FROM OLD.kind OR NEW.adapted_from_title IS DISTINCT FROM OLD.adapted_from_title
 OR (NEW.adapted_from_path_id IS NOT NULL AND NEW.adapted_from_path_id IS DISTINCT FROM OLD.adapted_from_path_id)
 OR (NEW.adapted_from_revision_id IS NOT NULL AND NEW.adapted_from_revision_id IS DISTINCT FROM OLD.adapted_from_revision_id)
 OR (NEW.kind='parent' AND NEW.owner_id IS DISTINCT FROM OLD.owner_id) THEN RAISE EXCEPTION 'Path ownership and provenance are fixed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_path_kind BEFORE INSERT OR UPDATE ON learning_path FOR EACH ROW EXECUTE FUNCTION guard_path_kind();

-- Parent paths stay private drafts. A parent revision is written once, sealed in
-- the same transaction, and never changes again.
CREATE FUNCTION guard_parent_path_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'Saved path versions cannot change' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT FROM learning_path WHERE id=NEW.path_id AND kind='parent') THEN
  IF NEW.status<>'draft' OR NEW.visibility<>'private' OR NEW.approved_at IS NOT NULL THEN RAISE EXCEPTION 'Parent paths stay private' USING ERRCODE='23514'; END IF;
 ELSIF NEW.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'Only parent path versions are sealed' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NEW.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'Add lessons before sealing a path version' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_parent_path_revision BEFORE INSERT OR UPDATE ON path_revision FOR EACH ROW EXECUTE FUNCTION guard_parent_path_revision();
CREATE FUNCTION require_sealed_parent_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.id AND p.kind='parent' AND r.sealed_at IS NULL) THEN
  RAISE EXCEPTION 'Save the whole path version at once' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER parent_revision_sealed AFTER INSERT ON path_revision DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_sealed_parent_revision();
-- A cascade from deleting the whole revision no longer finds it, so is allowed.
CREATE FUNCTION guard_sealed_path_item() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT FROM path_revision WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.path_revision_id ELSE NEW.path_revision_id END AND sealed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Saved path versions cannot change' USING ERRCODE='23514';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER guard_sealed_path_item BEFORE INSERT OR UPDATE OR DELETE ON path_item FOR EACH ROW EXECUTE FUNCTION guard_sealed_path_item();

-- Reviewers keep their access to curated paths only, never to parents' private paths.
CREATE OR REPLACE FUNCTION can_read_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND (owns_path(r.path_id) OR (app_can_review() AND path_is_curated(r.path_id)) OR saved_path_access(id) OR (r.visibility='public' AND r.status='approved' AND NOT EXISTS(
 SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')))))
$$;
CREATE OR REPLACE FUNCTION can_read_path(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT owns_path(target) OR (app_can_review() AND path_is_curated(target)) OR EXISTS(SELECT FROM path_revision WHERE path_id=target AND can_read_path_revision(id))
$$;
CREATE OR REPLACE FUNCTION can_edit_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision WHERE id=target AND (owns_path(path_id) OR (app_can_review() AND path_is_curated(path_id))))
$$;
DROP POLICY path_update ON learning_path;
CREATE POLICY path_update ON learning_path FOR UPDATE TO rootnest_content USING(owns_path(id) OR (app_can_review() AND kind='curated')) WITH CHECK(owner_id=app_actor() OR (app_can_review() AND kind='curated'));
DROP POLICY path_delete ON learning_path;
CREATE POLICY path_delete ON learning_path FOR DELETE TO rootnest_content USING(owns_path(id) OR (app_is_admin() AND kind='curated'));
DROP POLICY path_revision_write ON path_revision;
CREATE POLICY path_revision_write ON path_revision FOR ALL TO rootnest_content USING(owns_path(path_id) OR (app_can_review() AND path_is_curated(path_id))) WITH CHECK(owns_path(path_id) OR (app_can_review() AND path_is_curated(path_id)));
