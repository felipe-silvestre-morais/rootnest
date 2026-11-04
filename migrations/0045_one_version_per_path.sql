-- One version per learning path, as 0043 did for lessons. Revisions are no longer created:
-- an administrator changes an approved curated path in place, and a parent changes their own
-- path in place. Plans that hold a path follow its current lessons.

-- Assignments of every plan entry holding a path revision follow its current lessons. A lesson that
-- left the path goes from the plan unless it is on the calendar or was done; a done one stays as history.
CREATE FUNCTION sync_path_assignments(target uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 UPDATE assigned_lesson a SET position=i.position,retired_at=NULL,lesson_revision_id=i.lesson_revision_id
  FROM curriculum_entry e JOIN path_item i ON i.path_revision_id=e.path_revision_id
  WHERE e.path_revision_id=target AND a.entry_id=e.id AND a.lesson_id=i.lesson_id;
 INSERT INTO assigned_lesson(entry_id,position,lesson_id,lesson_revision_id)
  SELECT e.id,i.position,i.lesson_id,i.lesson_revision_id FROM curriculum_entry e JOIN path_item i ON i.path_revision_id=e.path_revision_id
  WHERE e.path_revision_id=target ON CONFLICT(entry_id,lesson_id) DO NOTHING;
 DELETE FROM assigned_lesson a USING curriculum_entry e WHERE a.entry_id=e.id AND e.path_revision_id=target AND a.scheduled_for IS NULL
  AND NOT EXISTS(SELECT FROM path_item i WHERE i.path_revision_id=target AND i.lesson_id=a.lesson_id) AND NOT EXISTS(SELECT FROM lesson_completion c WHERE c.assignment_id=a.id);
 UPDATE assigned_lesson a SET retired_at=now() FROM curriculum_entry e WHERE a.entry_id=e.id AND e.path_revision_id=target AND a.retired_at IS NULL AND a.scheduled_for IS NULL
  AND NOT EXISTS(SELECT FROM path_item i WHERE i.path_revision_id=target AND i.lesson_id=a.lesson_id);
$$;
REVOKE ALL ON FUNCTION sync_path_assignments(uuid) FROM PUBLIC;

-- Keep one revision per path: the newest public one, else the newest approved, else the newest.
CREATE TEMP TABLE kept_path_revision ON COMMIT DROP AS
 SELECT r.id AS old_id,k.id AS new_id FROM path_revision r
 JOIN (SELECT DISTINCT ON (path_id) path_id,id FROM path_revision ORDER BY path_id,(visibility='public') DESC,(status='approved') DESC,revision_number DESC) k ON k.path_id=r.path_id
 WHERE r.id<>k.id;
ALTER TABLE path_revision DISABLE TRIGGER USER;
ALTER TABLE path_item DISABLE TRIGGER USER;
ALTER TABLE path_event DISABLE TRIGGER USER;
ALTER TABLE saved_path DISABLE TRIGGER USER;
ALTER TABLE curriculum_entry DISABLE TRIGGER USER;
ALTER TABLE assigned_lesson DISABLE TRIGGER USER;
ALTER TABLE resource_review DISABLE TRIGGER USER;
ALTER TABLE content_report DISABLE TRIGGER USER;
ALTER TABLE learning_path DISABLE TRIGGER USER;
UPDATE saved_path t SET revision_id=k.new_id FROM kept_path_revision k WHERE t.revision_id=k.old_id;
UPDATE curriculum_entry t SET path_revision_id=k.new_id FROM kept_path_revision k WHERE t.path_revision_id=k.old_id;
UPDATE resource_review t SET revision_id=k.new_id FROM kept_path_revision k WHERE t.path_id IS NOT NULL AND t.revision_id=k.old_id;
UPDATE content_report t SET path_revision_id=k.new_id FROM kept_path_revision k WHERE t.path_revision_id=k.old_id;
UPDATE path_event t SET revision_id=k.new_id FROM kept_path_revision k WHERE t.revision_id=k.old_id;
UPDATE learning_path t SET adapted_from_revision_id=k.new_id FROM kept_path_revision k WHERE t.adapted_from_revision_id=k.old_id;
UPDATE generation_request t SET path_revision_id=k.new_id FROM kept_path_revision k WHERE t.path_revision_id=k.old_id;
SELECT sync_path_assignments(id) FROM (SELECT DISTINCT new_id AS id FROM kept_path_revision) moved;
DELETE FROM path_revision WHERE id IN (SELECT old_id FROM kept_path_revision);
UPDATE path_revision SET revision_number=1 WHERE revision_number<>1;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE path_revision ENABLE TRIGGER USER;
ALTER TABLE path_item ENABLE TRIGGER USER;
ALTER TABLE path_event ENABLE TRIGGER USER;
ALTER TABLE saved_path ENABLE TRIGGER USER;
ALTER TABLE curriculum_entry ENABLE TRIGGER USER;
ALTER TABLE assigned_lesson ENABLE TRIGGER USER;
ALTER TABLE resource_review ENABLE TRIGGER USER;
ALTER TABLE content_report ENABLE TRIGGER USER;
ALTER TABLE learning_path ENABLE TRIGGER USER;
ALTER TABLE path_revision ADD CONSTRAINT path_revision_one_per_path UNIQUE(path_id);
ALTER TABLE path_revision ADD CONSTRAINT path_revision_single_number CHECK(revision_number=1);
DROP FUNCTION saved_revision_number(uuid,text);

-- When the path last changed, for sorting the path workshop.
ALTER TABLE path_revision ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE path_revision DISABLE TRIGGER USER;
UPDATE path_revision r SET updated_at=greatest(r.created_at,r.approved_at,r.sealed_at,(SELECT max(e.created_at) FROM path_event e WHERE e.revision_id=r.id));
ALTER TABLE path_revision ENABLE TRIGGER USER;

-- A path changes in place when the change is marked as a live edit (set_config('rootnest.live_path_edit','on',true)):
-- an administrator for a curated path, the parent who owns it for their own.
CREATE FUNCTION live_path_edit(target uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('rootnest.live_path_edit',true),'')='on' AND CASE WHEN path_is_curated(target) THEN app_is_admin() ELSE owns_path(target) END
$$;
CREATE OR REPLACE FUNCTION guard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer; first_position integer; last_position integer; parent_owner text; sharing boolean;
  editable text[]=ARRAY['title','description','age_min','age_max','difficulty','objectives','prerequisites','parent_guidance','answers','minutes','activity_type','tags','edit_version','updated_at'];
  path_editable text[]=ARRAY['title','description','age_min','age_max','goal','prerequisites','tags','edit_version','updated_at','sealed_at'];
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
  sharing=false;
  IF TG_TABLE_NAME='path_revision' THEN sharing=EXISTS(SELECT FROM learning_path WHERE id=(to_jsonb(NEW)->>'path_id')::uuid AND kind='parent'); END IF;
  IF TG_OP='UPDATE' AND OLD.approved_at IS NOT NULL THEN
    IF TG_TABLE_NAME='lesson_revision' AND live_lesson_edit() THEN
      IF (to_jsonb(NEW)-editable-'status'-'visibility') IS DISTINCT FROM (to_jsonb(OLD)-editable-'status'-'visibility') THEN
        RAISE EXCEPTION 'Only lesson content can change' USING ERRCODE='23514';
      END IF;
    ELSIF TG_TABLE_NAME='path_revision' AND live_path_edit((to_jsonb(OLD)->>'path_id')::uuid) THEN
      IF (to_jsonb(NEW)-path_editable-'status'-'visibility') IS DISTINCT FROM (to_jsonb(OLD)-path_editable-'status'-'visibility') THEN
        RAISE EXCEPTION 'Only path content can change' USING ERRCODE='23514';
      END IF;
    ELSIF (to_jsonb(NEW)-'status'-'visibility') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'visibility') THEN
      RAISE EXCEPTION 'Approved revision content is immutable' USING ERRCODE='23514';
    END IF;
    IF NEW.status NOT IN ('approved','withdrawn') THEN RAISE EXCEPTION 'An approved lesson stays approved' USING ERRCODE='23514'; END IF;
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
CREATE OR REPLACE FUNCTION guard_revision_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; frozen timestamptz; path uuid;
BEGIN
  IF TG_TABLE_NAME='lesson_page' THEN
    target=CASE WHEN TG_OP='DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
    IF TG_OP='UPDATE' AND NEW.revision_id<>OLD.revision_id THEN RAISE EXCEPTION 'Cannot move pages between revisions' USING ERRCODE='23514'; END IF;
    SELECT approved_at INTO frozen FROM lesson_revision WHERE id=target FOR UPDATE;
    IF frozen IS NOT NULL AND live_lesson_edit() THEN frozen=NULL; END IF;
  ELSE
    target=CASE WHEN TG_OP='DELETE' THEN OLD.path_revision_id ELSE NEW.path_revision_id END;
    IF TG_OP='UPDATE' AND NEW.path_revision_id<>OLD.path_revision_id THEN RAISE EXCEPTION 'Cannot move items between revisions' USING ERRCODE='23514'; END IF;
    SELECT approved_at,path_id INTO frozen,path FROM path_revision WHERE id=target FOR UPDATE;
    IF frozen IS NOT NULL AND live_path_edit(path) THEN frozen=NULL; END IF;
  END IF;
  IF frozen IS NOT NULL THEN RAISE EXCEPTION 'Approved revision children are immutable' USING ERRCODE='23514'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE OR REPLACE FUNCTION guard_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='lesson' THEN
    IF NEW.origin='platform' AND (TG_OP='INSERT' OR OLD.origin IS DISTINCT FROM NEW.origin) AND NOT app_is_admin() THEN
      RAISE EXCEPTION 'Platform attribution is administrator-managed' USING ERRCODE='42501';
    END IF;
    IF TG_OP='UPDATE' AND NEW.primary_topic_id<>OLD.primary_topic_id AND NOT live_lesson_edit() AND EXISTS(SELECT FROM lesson_revision WHERE lesson_id=OLD.id AND approved_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
    END IF;
  ELSIF TG_OP='UPDATE' AND NEW.subject_id<>OLD.subject_id AND NOT live_path_edit(OLD.id) AND EXISTS(SELECT FROM path_revision WHERE path_id=OLD.id AND approved_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

-- Parent paths: saved and sealed, then changed only by their owner as a live edit; sharing rules are as in 0025.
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
 IF (to_jsonb(NEW)-'status'-'visibility'-'approved_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'visibility'-'approved_at') AND NOT live_path_edit(NEW.path_id) THEN RAISE EXCEPTION 'Saved path versions cannot change' USING ERRCODE='23514'; END IF;
 IF (NEW.status,NEW.visibility) IS NOT DISTINCT FROM (OLD.status,OLD.visibility) THEN RETURN NEW; END IF;
 IF NEW.status='approved' AND NEW.visibility='public' THEN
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
CREATE OR REPLACE FUNCTION guard_sealed_path_item() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE path uuid;
BEGIN
 SELECT path_id INTO path FROM path_revision WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.path_revision_id ELSE NEW.path_revision_id END AND sealed_at IS NOT NULL;
 IF path IS NOT NULL AND NOT live_path_edit(path) THEN RAISE EXCEPTION 'Saved path versions cannot change' USING ERRCODE='23514'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;

-- At the end of a live edit, an approved path must still be one families can use, and plans holding it follow its lessons.
-- Runs once per path per transaction.
CREATE FUNCTION check_live_path() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE target uuid; r path_revision; n integer; mark text;
BEGIN
 -- Separate branches: a row only has its own table's fields.
 IF TG_TABLE_NAME='path_revision' THEN target=NEW.id; ELSIF TG_OP='DELETE' THEN target=OLD.path_revision_id; ELSE target=NEW.path_revision_id; END IF;
 SELECT * INTO r FROM path_revision WHERE id=target;
 IF r.id IS NULL OR NOT live_path_edit(r.path_id) THEN RETURN NULL; END IF;
 mark='rootnest.path_checked_'||replace(target::text,'-','_');
 IF current_setting(mark,true)='on' THEN RETURN NULL; END IF;
 PERFORM set_config(mark,'on',true);
 IF r.status='approved' THEN
  SELECT count(*) INTO n FROM path_item WHERE path_revision_id=target;
  IF n NOT BETWEEN 1 AND 30 OR (SELECT min(position)<>1 OR max(position)<>n FROM path_item WHERE path_revision_id=target) THEN RAISE EXCEPTION 'rootnest:path-lessons' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=target AND (l.status<>'approved' OR r.visibility='public' AND l.visibility<>'public')) THEN RAISE EXCEPTION 'rootnest:path-published' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=target AND (l.age_min>r.age_min OR l.age_max<r.age_max)) THEN RAISE EXCEPTION 'rootnest:path-ages' USING ERRCODE='23514'; END IF;
  IF path_is_curated(r.path_id) AND (btrim(r.goal)='' OR jsonb_array_length(r.tags)=0) THEN RAISE EXCEPTION 'rootnest:path-goal' USING ERRCODE='23514'; END IF;
  IF NOT path_is_curated(r.path_id) AND r.visibility='public' AND (path_text_flagged(target) OR jsonb_array_length(r.tags)=0) THEN RAISE EXCEPTION 'rootnest:share-text' USING ERRCODE='23514'; END IF;
 END IF;
 PERFORM sync_path_assignments(target);
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER live_path_revision AFTER UPDATE ON path_revision DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_live_path();
CREATE CONSTRAINT TRIGGER live_path_item AFTER INSERT OR UPDATE OR DELETE ON path_item DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_live_path();

-- Each live change to a curated path: who, when and which parts.
CREATE TABLE path_change (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path_id uuid NOT NULL REFERENCES learning_path(id) ON DELETE CASCADE,
  actor_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  fields jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(fields)='array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX path_change_path ON path_change(path_id,created_at DESC);
ALTER TABLE path_change ENABLE ROW LEVEL SECURITY;
CREATE POLICY path_change_read ON path_change FOR SELECT TO rootnest_content USING(app_can_review());
CREATE POLICY path_change_add ON path_change FOR INSERT TO rootnest_content WITH CHECK(app_is_admin() AND actor_id=app_actor());
GRANT SELECT,INSERT ON path_change TO rootnest_content;
