-- Restrict identity edits and publication transitions, including private-approved -> public.
CREATE FUNCTION guard_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='lesson' THEN
    IF NEW.origin='platform' AND NOT app_is_admin() THEN RAISE EXCEPTION 'Platform attribution is administrator-managed' USING ERRCODE='42501'; END IF;
    IF TG_OP='UPDATE' AND NEW.primary_topic_id<>OLD.primary_topic_id AND EXISTS(SELECT FROM lesson_revision WHERE lesson_id=OLD.id AND approved_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
    END IF;
  ELSIF TG_OP='UPDATE' AND NEW.subject_id<>OLD.subject_id AND EXISTS(SELECT FROM path_revision WHERE path_id=OLD.id AND approved_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Approved classification is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_lesson_identity BEFORE INSERT OR UPDATE ON lesson FOR EACH ROW EXECUTE FUNCTION guard_identity();
CREATE TRIGGER guard_path_identity BEFORE UPDATE ON learning_path FOR EACH ROW EXECUTE FUNCTION guard_identity();

CREATE OR REPLACE FUNCTION guard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer; first_position integer; last_position integer; parent_owner text;
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.approved_at IS NOT NULL THEN
      IF TG_TABLE_NAME='lesson_revision' THEN SELECT owner_id INTO parent_owner FROM lesson WHERE id=OLD.lesson_id;
      ELSE SELECT owner_id INTO parent_owner FROM learning_path WHERE id=OLD.path_id; END IF;
      IF NOT (OLD.visibility='private' AND pg_trigger_depth()>1 AND parent_owner=nullif(current_setting('entrello.erasing_user',true),'')) THEN
        RAISE EXCEPTION 'Approved revisions cannot be deleted' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' AND OLD.approved_at IS NOT NULL THEN
    IF (to_jsonb(NEW)-'status'-'visibility') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'visibility') THEN
      RAISE EXCEPTION 'Approved revision content is immutable' USING ERRCODE='23514';
    END IF;
    IF NEW.status NOT IN ('approved','withdrawn') THEN RAISE EXCEPTION 'Create a new revision to edit' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.status IN ('approved','withdrawn') OR NEW.approved_at IS NOT NULL THEN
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

CREATE FUNCTION erase_parent_private_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  PERFORM set_config('entrello.erasing_user',OLD.id,true);
  DELETE FROM path_revision WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id) AND visibility='private';
  DELETE FROM learning_path WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM path_revision WHERE path_id=learning_path.id);
  DELETE FROM lesson_revision WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=OLD.id) AND visibility='private';
  DELETE FROM lesson WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM lesson_revision WHERE lesson_id=lesson.id);
  DELETE FROM auth_verification WHERE value=OLD.id OR identifier=OLD.email;
  PERFORM set_config('entrello.erasing_user','',true);
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION erase_parent_private_content() FROM PUBLIC;
CREATE TRIGGER erase_private_content BEFORE DELETE ON auth_user FOR EACH ROW EXECUTE FUNCTION erase_parent_private_content();
