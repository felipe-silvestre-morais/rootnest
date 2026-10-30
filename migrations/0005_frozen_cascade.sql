CREATE FUNCTION guard_frozen_deletion() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_owner text;
BEGIN
  IF OLD.approved_at IS NULL THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME='lesson_revision' THEN SELECT owner_id INTO parent_owner FROM lesson WHERE id=OLD.lesson_id;
  ELSE SELECT owner_id INTO parent_owner FROM learning_path WHERE id=OLD.path_id; END IF;
  -- Cascades may already have removed the parent; NULL is denial, never permission.
  IF NOT coalesce(OLD.visibility='private' AND pg_trigger_depth()>1 AND parent_owner=nullif(current_setting('rootnest.erasing_user',true),''),false) THEN
    RAISE EXCEPTION 'Approved revisions cannot be deleted outside private account erasure' USING ERRCODE='23514';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER frozen_lesson_deletion BEFORE DELETE ON lesson_revision FOR EACH ROW EXECUTE FUNCTION guard_frozen_deletion();
CREATE TRIGGER frozen_path_deletion BEFORE DELETE ON path_revision FOR EACH ROW EXECUTE FUNCTION guard_frozen_deletion();
