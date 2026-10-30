-- Spec 16 (revised): parents share their own paths with the community without
-- editorial approval. A path only collects lessons that already passed review, so
-- sharing publishes the parent's sealed version when every lesson is published and
-- its text passes the same screening as comments. Moderators can stop sharing.
ALTER TABLE learning_path ADD COLUMN adapted_from_parent boolean NOT NULL DEFAULT false;
ALTER TABLE learning_path ADD COLUMN share_blocked_at timestamptz;
ALTER TABLE learning_path ADD COLUMN share_blocked_reason text NOT NULL DEFAULT '' CHECK(length(share_blocked_reason)<=1000);
ALTER TABLE learning_path ADD COLUMN removed_at timestamptz;

CREATE FUNCTION path_text_flagged(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT review_text_flagged(title||' '||description||' '||goal||' '||(SELECT coalesce(string_agg(value,' '),'') FROM jsonb_array_elements_text(prerequisites))) FROM path_revision WHERE id=target
$$;

CREATE OR REPLACE FUNCTION guard_path_kind() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF current_user='rootnest_content' AND NOT app_is_admin() THEN NEW.kind='parent'; END IF;
  IF NEW.kind='curated' AND (NEW.adapted_from_path_id IS NOT NULL OR NEW.adapted_from_title<>'') THEN RAISE EXCEPTION 'Curated paths are not adaptations' USING ERRCODE='23514'; END IF;
  IF NEW.share_blocked_at IS NOT NULL OR NEW.removed_at IS NOT NULL THEN RAISE EXCEPTION 'A new path starts unshared' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.kind IS DISTINCT FROM OLD.kind OR NEW.adapted_from_title IS DISTINCT FROM OLD.adapted_from_title OR NEW.adapted_from_parent IS DISTINCT FROM OLD.adapted_from_parent
 OR (NEW.adapted_from_path_id IS NOT NULL AND NEW.adapted_from_path_id IS DISTINCT FROM OLD.adapted_from_path_id)
 OR (NEW.adapted_from_revision_id IS NOT NULL AND NEW.adapted_from_revision_id IS DISTINCT FROM OLD.adapted_from_revision_id)
 OR (NEW.kind='parent' AND NEW.owner_id IS NOT NULL AND NEW.owner_id IS DISTINCT FROM OLD.owner_id) THEN RAISE EXCEPTION 'Path ownership and provenance are fixed' USING ERRCODE='23514'; END IF;
 IF (NEW.share_blocked_at,NEW.share_blocked_reason) IS DISTINCT FROM (OLD.share_blocked_at,OLD.share_blocked_reason) AND NOT app_can_review() THEN RAISE EXCEPTION 'Only moderators stop sharing' USING ERRCODE='42501'; END IF;
 IF OLD.removed_at IS NOT NULL AND NEW.removed_at IS DISTINCT FROM OLD.removed_at THEN RAISE EXCEPTION 'A removed path stays removed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

-- Parent versions: written once and sealed; afterwards only sharing changes.
CREATE OR REPLACE FUNCTION guard_parent_path_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p learning_path;
BEGIN
 SELECT * INTO p FROM learning_path WHERE id=NEW.path_id;
 IF p.kind IS DISTINCT FROM 'parent' THEN
  IF NEW.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'Only parent path versions are sealed' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'draft' OR NEW.visibility<>'private' OR NEW.approved_at IS NOT NULL OR NEW.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'Parent path versions start as private drafts' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.sealed_at IS NULL THEN
  IF NEW.status<>'draft' OR NEW.visibility<>'private' THEN RAISE EXCEPTION 'Save the whole path version before sharing' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-'status'-'visibility'-'approved_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'visibility'-'approved_at') THEN RAISE EXCEPTION 'Saved path versions cannot change' USING ERRCODE='23514'; END IF;
 IF (NEW.status,NEW.visibility) IS NOT DISTINCT FROM (OLD.status,OLD.visibility) THEN RETURN NEW; END IF;
 IF NEW.status='approved' AND NEW.visibility='public' THEN
  -- Share (or share again): the owner, an unblocked path, published lessons only, clean text.
  IF p.owner_id IS DISTINCT FROM app_actor() OR OLD.status NOT IN ('draft','approved') THEN RAISE EXCEPTION 'Only the parent who made this path can share it' USING ERRCODE='42501'; END IF;
  IF p.share_blocked_at IS NOT NULL OR p.removed_at IS NOT NULL THEN RAISE EXCEPTION 'rootnest:share-blocked' USING ERRCODE='42501'; END IF;
  IF path_text_flagged(NEW.id) THEN RAISE EXCEPTION 'rootnest:share-text' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=NEW.id AND (l.status<>'approved' OR l.visibility<>'public')) THEN RAISE EXCEPTION 'rootnest:share-lessons' USING ERRCODE='23514'; END IF;
 ELSIF OLD.status='approved' AND NEW.status='approved' AND NEW.visibility='private' THEN
  IF p.owner_id IS DISTINCT FROM app_actor() AND NOT app_can_review() AND p.owner_id IS DISTINCT FROM nullif(current_setting('rootnest.erasing_user',true),'') THEN RAISE EXCEPTION 'Only the parent or a moderator can stop sharing' USING ERRCODE='42501'; END IF;
 ELSIF OLD.status='approved' AND NEW.status='withdrawn' THEN
  IF NOT app_can_review() THEN RAISE EXCEPTION 'Only moderators withdraw a shared path' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'This path change is not allowed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

-- Editorial rules for curated paths no longer apply to parent paths, whose
-- sharing rules are above. Moderators still need a reason to remove one.
CREATE OR REPLACE FUNCTION guard_curated_path() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE note jsonb=coalesce(nullif(current_setting('rootnest.path_decision',true),'')::jsonb,'{}'); reason text; n integer;
BEGIN
 reason=btrim(coalesce(note->>'reason',''));
 IF NOT path_is_curated(NEW.path_id) THEN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.visibility IS DISTINCT FROM OLD.visibility) AND app_can_review() AND NOT owns_path(NEW.path_id) AND reason='' THEN RAISE EXCEPTION 'Add a reason' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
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

-- Same as 0003, except a parent may publish their own path version (the parent
-- trigger above decides whether sharing is allowed).
CREATE OR REPLACE FUNCTION guard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer; first_position integer; last_position integer; parent_owner text; sharing boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.approved_at IS NOT NULL THEN
      IF TG_TABLE_NAME='lesson_revision' THEN SELECT owner_id INTO parent_owner FROM lesson WHERE id=OLD.lesson_id;
      ELSE SELECT owner_id INTO parent_owner FROM learning_path WHERE id=OLD.path_id; END IF;
      IF NOT (OLD.visibility='private' AND pg_trigger_depth()>1 AND parent_owner=nullif(current_setting('rootnest.erasing_user',true),'')) THEN
        RAISE EXCEPTION 'Approved revisions cannot be deleted' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN OLD;
  END IF;
  sharing=TG_TABLE_NAME='path_revision' AND EXISTS(SELECT FROM learning_path WHERE id=NEW.path_id AND kind='parent');
  IF TG_OP='UPDATE' AND OLD.approved_at IS NOT NULL THEN
    IF (to_jsonb(NEW)-'status'-'visibility') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'visibility') THEN
      RAISE EXCEPTION 'Approved revision content is immutable' USING ERRCODE='23514';
    END IF;
    IF NEW.status NOT IN ('approved','withdrawn') THEN RAISE EXCEPTION 'Create a new revision to edit' USING ERRCODE='23514'; END IF;
  END IF;
  IF (NEW.status IN ('approved','withdrawn') OR NEW.approved_at IS NOT NULL) AND NOT sharing THEN
    IF NOT app_can_review() THEN RAISE EXCEPTION 'Editorial approval requires a moderator' USING ERRCODE='42501'; END IF;
  END IF;
  IF NEW.status='approved' AND (TG_OP='INSERT' OR OLD.status<>'approved' OR OLD.visibility IS DISTINCT FROM NEW.visibility) THEN
    IF TG_TABLE_NAME='lesson_revision' THEN
      SELECT count(*),min(page_number) INTO total,first_position FROM lesson_page WHERE revision_id=NEW.id;
      IF total NOT BETWEEN 1 AND 2 OR first_position<>1 THEN RAISE EXCEPTION 'Approved lessons need one or two ordered pages starting at one' USING ERRCODE='23514'; END IF;
    ELSE
      SELECT count(*),min(position),max(position) INTO total,first_position,last_position FROM path_item WHERE path_revision_id=NEW.id;
      IF total<1 OR first_position<>1 OR last_position<>total THEN RAISE EXCEPTION 'Approved paths need contiguous ordered lessons' USING ERRCODE='23514'; END IF;
      IF NEW.visibility='public' AND EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=NEW.id AND (l.status<>'approved' OR l.visibility<>'public')) THEN
        RAISE EXCEPTION 'Public paths require public approved lesson revisions' USING ERRCODE='23514';
      END IF;
    END IF;
    NEW.approved_at=coalesce(OLD.approved_at,now());
  END IF;
  RETURN NEW;
END $$;

-- Moderators may change only the publication of a parent path that is or was shared.
DROP POLICY path_revision_write ON path_revision;
CREATE POLICY path_revision_write ON path_revision FOR ALL TO rootnest_content
 USING(owns_path(path_id) OR (app_can_review() AND (path_is_curated(path_id) OR approved_at IS NOT NULL)))
 WITH CHECK(owns_path(path_id) OR (app_can_review() AND (path_is_curated(path_id) OR approved_at IS NOT NULL)));
-- Moderators block further sharing through this function only.
CREATE FUNCTION stop_sharing_path(target uuid,reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT app_can_review() THEN RAISE EXCEPTION 'Only moderators stop sharing' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(reason,'')))<5 THEN RAISE EXCEPTION 'Add a reason' USING ERRCODE='23514'; END IF;
 UPDATE learning_path SET share_blocked_at=now(),share_blocked_reason=btrim(reason) WHERE id=target AND kind='parent';
 IF NOT FOUND THEN RAISE EXCEPTION 'This shared path could not be found' USING ERRCODE='23503'; END IF;
 PERFORM set_config('rootnest.path_decision',jsonb_build_object('action','stop-sharing','reason',btrim(reason))::text,true);
 UPDATE path_revision SET visibility='private' WHERE path_id=target AND status='approved' AND visibility='public';
END $$;
REVOKE ALL ON FUNCTION stop_sharing_path(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stop_sharing_path(uuid,text) TO rootnest_content;

-- Any family may plan a shared parent path, like a curated one.
CREATE OR REPLACE FUNCTION guard_curriculum_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE parent text; label text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-'position') IS DISTINCT FROM (to_jsonb(OLD)-'position') THEN RAISE EXCEPTION 'Only the order of a plan can change' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT k.parent_id INTO parent FROM curriculum c JOIN child_profile k ON k.id=c.child_id WHERE c.id=NEW.curriculum_id FOR UPDATE OF c;
 IF parent IS NULL OR parent IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Plan only for your own children' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM curriculum_entry WHERE curriculum_id=NEW.curriculum_id)>=100 THEN RAISE EXCEPTION 'rootnest:entry-limit' USING ERRCODE='23514'; END IF;
 IF NEW.lesson_revision_id IS NOT NULL THEN
  SELECT title INTO label FROM lesson_revision WHERE id=NEW.lesson_revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND visibility='public';
 ELSE
  SELECT r.title INTO label FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.path_revision_id AND r.path_id=NEW.path_id AND (
   (p.kind='parent' AND p.owner_id=parent AND r.sealed_at IS NOT NULL AND p.removed_at IS NULL)
   OR (r.status='approved' AND r.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public'))));
 END IF;
 IF label IS NULL THEN RAISE EXCEPTION 'rootnest:unavailable' USING ERRCODE='23514'; END IF;
 NEW.title=label;NEW.added_at=now();
 RETURN NEW;
END $$;

-- Deleting an account stops sharing its paths. Families who saved or planned a
-- version keep it; everything else private is erased as before.
CREATE OR REPLACE FUNCTION erase_parent_private_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM set_config('rootnest.erasing_user',OLD.id,true);
 DELETE FROM child_profile WHERE parent_id=OLD.id;
 UPDATE path_revision SET visibility='private' WHERE visibility='public' AND path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id AND kind='parent');
 DELETE FROM path_revision r WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_path b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM curriculum_entry e WHERE e.path_revision_id=r.id);
 DELETE FROM learning_path WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM path_revision WHERE path_id=learning_path.id);
 DELETE FROM lesson_revision r WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_lesson b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM path_item i WHERE i.lesson_revision_id=r.id)
 AND NOT EXISTS(SELECT FROM curriculum_entry e WHERE e.lesson_revision_id=r.id);
 DELETE FROM lesson WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM lesson_revision WHERE lesson_id=lesson.id);
 DELETE FROM auth_verification WHERE value=OLD.id OR identifier=OLD.email;
 PERFORM set_config('rootnest.erasing_user','',true);RETURN OLD;
END $$;
