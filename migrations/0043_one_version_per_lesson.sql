-- One version per lesson. Revisions are no longer created: an approved lesson is changed
-- in place by an administrator, and each such change is recorded in lesson_change.

-- Keep one revision per lesson: the newest public one, else the newest approved, else the newest.
CREATE TEMP TABLE kept_revision ON COMMIT DROP AS
 SELECT r.id AS old_id,k.id AS new_id FROM lesson_revision r
 JOIN (SELECT DISTINCT ON (lesson_id) lesson_id,id FROM lesson_revision ORDER BY lesson_id,(visibility='public') DESC,(status='approved') DESC,revision_number DESC) k ON k.lesson_id=r.lesson_id
 WHERE r.id<>k.id;
ALTER TABLE lesson_revision DISABLE TRIGGER USER;
ALTER TABLE lesson_page DISABLE TRIGGER USER;
ALTER TABLE revision_asset DISABLE TRIGGER USER;
ALTER TABLE revision_source DISABLE TRIGGER USER;
ALTER TABLE contribution_agreement DISABLE TRIGGER USER;
ALTER TABLE editorial_event DISABLE TRIGGER USER;
ALTER TABLE curriculum_entry DISABLE TRIGGER USER;
ALTER TABLE assigned_lesson DISABLE TRIGGER USER;
ALTER TABLE lesson_completion DISABLE TRIGGER USER;
ALTER TABLE saved_lesson DISABLE TRIGGER USER;
ALTER TABLE path_item DISABLE TRIGGER USER;
ALTER TABLE resource_review DISABLE TRIGGER USER;
ALTER TABLE content_report DISABLE TRIGGER USER;
-- Everything that pointed at a dropped revision now points at the kept one of the same lesson.
UPDATE path_item t SET lesson_revision_id=k.new_id FROM kept_revision k WHERE t.lesson_revision_id=k.old_id;
UPDATE curriculum_entry t SET lesson_revision_id=k.new_id FROM kept_revision k WHERE t.lesson_revision_id=k.old_id;
UPDATE assigned_lesson t SET lesson_revision_id=k.new_id FROM kept_revision k WHERE t.lesson_revision_id=k.old_id;
UPDATE lesson_completion t SET lesson_revision_id=k.new_id FROM kept_revision k WHERE t.lesson_revision_id=k.old_id;
UPDATE saved_lesson t SET revision_id=k.new_id FROM kept_revision k WHERE t.revision_id=k.old_id;
UPDATE resource_review t SET revision_id=k.new_id FROM kept_revision k WHERE t.lesson_id IS NOT NULL AND t.revision_id=k.old_id;
UPDATE content_report t SET lesson_revision_id=k.new_id FROM kept_revision k WHERE t.lesson_revision_id=k.old_id;
UPDATE editorial_event t SET revision_id=k.new_id FROM kept_revision k WHERE t.revision_id=k.old_id;
UPDATE generation_request t SET revision_id=k.new_id FROM kept_revision k WHERE t.revision_id=k.old_id;
DELETE FROM lesson_revision WHERE id IN (SELECT old_id FROM kept_revision);
UPDATE lesson_revision SET revision_number=1 WHERE revision_number<>1;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE lesson_revision ENABLE TRIGGER USER;
ALTER TABLE lesson_page ENABLE TRIGGER USER;
ALTER TABLE revision_asset ENABLE TRIGGER USER;
ALTER TABLE revision_source ENABLE TRIGGER USER;
ALTER TABLE contribution_agreement ENABLE TRIGGER USER;
ALTER TABLE editorial_event ENABLE TRIGGER USER;
ALTER TABLE curriculum_entry ENABLE TRIGGER USER;
ALTER TABLE assigned_lesson ENABLE TRIGGER USER;
ALTER TABLE lesson_completion ENABLE TRIGGER USER;
ALTER TABLE saved_lesson ENABLE TRIGGER USER;
ALTER TABLE path_item ENABLE TRIGGER USER;
ALTER TABLE resource_review ENABLE TRIGGER USER;
ALTER TABLE content_report ENABLE TRIGGER USER;
ALTER TABLE lesson_revision ADD CONSTRAINT lesson_revision_one_per_lesson UNIQUE(lesson_id);
ALTER TABLE lesson_revision ADD CONSTRAINT lesson_revision_single_number CHECK(revision_number=1);
-- Moving a planned lesson to a newer version no longer exists.
DROP FUNCTION update_assignment(uuid,uuid);

-- When the lesson last changed, for sorting the Lesson Studio.
ALTER TABLE lesson_revision ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE lesson_revision DISABLE TRIGGER USER;
UPDATE lesson_revision r SET updated_at=greatest(r.created_at,r.approved_at,(SELECT max(e.created_at) FROM editorial_event e WHERE e.revision_id=r.id));
ALTER TABLE lesson_revision ENABLE TRIGGER USER;
CREATE INDEX lesson_revision_updated ON lesson_revision(updated_at DESC,id);
CREATE INDEX lesson_revision_status ON lesson_revision(status,visibility);

-- Lesson Studio search: partial words and small typos over title, summary and tags.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE FUNCTION lesson_admin_text(title text,description text,tags jsonb) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT lower(coalesce(title,'')||' '||coalesce(description,'')||' '||coalesce(tags::text,''))
$$;
CREATE INDEX lesson_revision_admin_search ON lesson_revision USING gin(lesson_admin_text(title,description,tags) gin_trgm_ops);

-- An administrator may change an approved lesson's content in place when the change is
-- marked as a live edit (set_config('rootnest.live_edit','on',true)).
CREATE FUNCTION live_lesson_edit() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app_is_admin() AND coalesce(current_setting('rootnest.live_edit',true),'')='on'
$$;
CREATE OR REPLACE FUNCTION guard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer; first_position integer; last_position integer; parent_owner text; sharing boolean;
  editable text[]=ARRAY['title','description','age_min','age_max','difficulty','objectives','prerequisites','parent_guidance','answers','minutes','activity_type','tags','edit_version','updated_at'];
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
DECLARE target uuid; frozen timestamptz;
BEGIN
  IF TG_TABLE_NAME='lesson_page' THEN
    target=CASE WHEN TG_OP='DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
    IF TG_OP='UPDATE' AND NEW.revision_id<>OLD.revision_id THEN RAISE EXCEPTION 'Cannot move pages between revisions' USING ERRCODE='23514'; END IF;
    SELECT approved_at INTO frozen FROM lesson_revision WHERE id=target FOR UPDATE;
    IF frozen IS NOT NULL AND live_lesson_edit() THEN frozen=NULL; END IF;
  ELSE
    target=CASE WHEN TG_OP='DELETE' THEN OLD.path_revision_id ELSE NEW.path_revision_id END;
    IF TG_OP='UPDATE' AND NEW.path_revision_id<>OLD.path_revision_id THEN RAISE EXCEPTION 'Cannot move items between revisions' USING ERRCODE='23514'; END IF;
    SELECT approved_at INTO frozen FROM path_revision WHERE id=target FOR UPDATE;
  END IF;
  IF frozen IS NOT NULL THEN RAISE EXCEPTION 'Approved revision children are immutable' USING ERRCODE='23514'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE OR REPLACE FUNCTION guard_asset_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; frozen timestamptz;
BEGIN
 target=CASE WHEN TG_OP='DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
 SELECT approved_at INTO frozen FROM lesson_revision WHERE id=target FOR UPDATE;
 IF frozen IS NOT NULL AND NOT live_lesson_edit() THEN RAISE EXCEPTION 'Approved media references are immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP<>'DELETE' THEN
   IF TG_OP='UPDATE' AND (NEW.revision_id<>OLD.revision_id OR NEW.asset_id<>OLD.asset_id) THEN RAISE EXCEPTION 'Replace draft references explicitly' USING ERRCODE='23514'; END IF;
   PERFORM id FROM media_asset WHERE id=NEW.asset_id AND state='ready' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Illustration must be ready' USING ERRCODE='23514'; END IF;
 END IF;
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
  ELSIF TG_OP='UPDATE' AND NEW.subject_id<>OLD.subject_id AND EXISTS(SELECT FROM path_revision WHERE path_id=OLD.id AND approved_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

-- Who changed a live lesson, when, and which parts. Append-only.
CREATE TABLE lesson_change (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES lesson(id) ON DELETE CASCADE,
  actor_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  fields jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(fields)='array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_change_lesson ON lesson_change(lesson_id,created_at DESC);
ALTER TABLE lesson_change ENABLE ROW LEVEL SECURITY;
CREATE POLICY lesson_change_read ON lesson_change FOR SELECT TO rootnest_content USING(app_can_review());
CREATE POLICY lesson_change_add ON lesson_change FOR INSERT TO rootnest_content WITH CHECK(app_is_admin() AND actor_id=app_actor());
GRANT SELECT,INSERT ON lesson_change TO rootnest_content;
