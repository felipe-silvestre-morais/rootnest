-- A title snapshot, like saved items, so a plan can still name a withdrawn entry.
ALTER TABLE curriculum_entry ADD COLUMN title text NOT NULL DEFAULT '' CHECK(length(title)<=180);
CREATE OR REPLACE FUNCTION guard_curriculum_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE parent text; label text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-'position') IS DISTINCT FROM (to_jsonb(OLD)-'position') THEN RAISE EXCEPTION 'Only the order of a plan can change' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT k.parent_id INTO parent FROM curriculum c JOIN child_profile k ON k.id=c.child_id WHERE c.id=NEW.curriculum_id FOR UPDATE OF c;
 IF parent IS NULL OR parent IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Plan only for your own children' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM curriculum_entry WHERE curriculum_id=NEW.curriculum_id)>=100 THEN RAISE EXCEPTION 'entrello:entry-limit' USING ERRCODE='23514'; END IF;
 IF NEW.lesson_revision_id IS NOT NULL THEN
  SELECT title INTO label FROM lesson_revision WHERE id=NEW.lesson_revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND visibility='public';
 ELSE
  SELECT r.title INTO label FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.path_revision_id AND r.path_id=NEW.path_id AND (
   (p.kind='parent' AND p.owner_id=parent AND r.sealed_at IS NOT NULL)
   OR (p.kind='curated' AND r.status='approved' AND r.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public'))));
 END IF;
 IF label IS NULL THEN RAISE EXCEPTION 'entrello:unavailable' USING ERRCODE='23514'; END IF;
 NEW.title=label;NEW.added_at=now();
 RETURN NEW;
END $$;
