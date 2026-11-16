-- A published path's cover can change as a live edit, like its title or summary (0053, 0045).
CREATE OR REPLACE FUNCTION guard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer; first_position integer; last_position integer; parent_owner text; sharing boolean;
  editable text[]=ARRAY['title','description','age_min','age_max','difficulty','objectives','prerequisites','parent_guidance','answers','minutes','activity_type','tags','edit_version','updated_at'];
  path_editable text[]=ARRAY['title','description','age_min','age_max','goal','prerequisites','tags','edit_version','updated_at','sealed_at','cover_asset_id'];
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
