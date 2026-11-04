-- My Plan becomes one dated calendar per account. Child profiles go away: every
-- child's plans merge into one, duplicates combine and all progress is kept.
-- Dates are the family's own wall-clock times, so they carry no time zone.
ALTER TABLE assigned_lesson ADD COLUMN scheduled_for timestamp;
ALTER TABLE curriculum ADD COLUMN parent_id text REFERENCES auth_user(id) ON DELETE CASCADE;
UPDATE curriculum c SET parent_id=k.parent_id FROM child_profile k WHERE k.id=c.child_id;
DROP TRIGGER guard_curriculum ON curriculum;
ALTER TABLE curriculum_entry DISABLE TRIGGER guard_curriculum_entry;

CREATE TEMP TABLE kept_plan ON COMMIT DROP AS SELECT DISTINCT ON(parent_id) parent_id,id FROM curriculum ORDER BY parent_id,active DESC,created_at,id;
-- The newest version of a duplicated lesson or path survives.
CREATE TEMP TABLE merged_entry ON COMMIT DROP AS SELECT e.id,first_value(e.id) OVER (PARTITION BY c.parent_id,e.lesson_id,e.path_id ORDER BY coalesce(l.revision_number,p.revision_number) DESC NULLS LAST,e.added_at,e.id) AS keep_id
 FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id LEFT JOIN lesson_revision l ON l.id=e.lesson_revision_id LEFT JOIN path_revision p ON p.id=e.path_revision_id;
CREATE TEMP TABLE merged_assignment ON COMMIT DROP AS SELECT a.id,m.keep_id,coalesce(k.id,first_value(a.id) OVER (PARTITION BY m.keep_id,a.lesson_id ORDER BY a.id)) AS keep_assignment
 FROM assigned_lesson a JOIN merged_entry m ON m.id=a.entry_id LEFT JOIN assigned_lesson k ON k.entry_id=m.keep_id AND k.lesson_id=a.lesson_id WHERE m.id<>m.keep_id;
UPDATE lesson_completion x SET assignment_id=m.keep_assignment FROM merged_assignment m WHERE x.assignment_id=m.id AND m.keep_assignment<>m.id;
-- A lesson only the duplicate still held stays as history, if it was ever done.
UPDATE assigned_lesson a SET entry_id=m.keep_id,retired_at=coalesce(a.retired_at,now()) FROM merged_assignment m WHERE a.id=m.id AND m.keep_assignment=m.id AND EXISTS(SELECT FROM lesson_completion x WHERE x.assignment_id=a.id);
DELETE FROM curriculum_entry e USING merged_entry m WHERE e.id=m.id AND m.id<>m.keep_id;
UPDATE curriculum_entry e SET curriculum_id=r.plan_id,position=r.n FROM (SELECT x.id,k.id AS plan_id,row_number() OVER (PARTITION BY c.parent_id ORDER BY c.active DESC,c.created_at,x.position,x.id)::int AS n
 FROM curriculum_entry x JOIN curriculum c ON c.id=x.curriculum_id JOIN kept_plan k ON k.parent_id=c.parent_id) r WHERE r.id=e.id;
DELETE FROM curriculum c WHERE NOT EXISTS(SELECT FROM kept_plan k WHERE k.id=c.id);
SET CONSTRAINTS curriculum_entry_position IMMEDIATE;
ALTER TABLE curriculum_entry ENABLE TRIGGER guard_curriculum_entry;

CREATE OR REPLACE FUNCTION owns_curriculum(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM curriculum WHERE id=target AND parent_id=app_actor())
$$;
CREATE OR REPLACE FUNCTION owns_assignment(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id JOIN curriculum c ON c.id=e.curriculum_id WHERE a.id=target AND c.parent_id=app_actor())
$$;
DROP POLICY curriculum_own ON curriculum;
CREATE POLICY curriculum_own ON curriculum FOR ALL TO rootnest_content USING(parent_id=app_actor()) WITH CHECK(parent_id=app_actor());
ALTER TABLE curriculum ALTER COLUMN parent_id SET NOT NULL;
ALTER TABLE curriculum ADD CONSTRAINT curriculum_one_per_parent UNIQUE(parent_id);
ALTER TABLE curriculum DROP COLUMN child_id,DROP COLUMN active,DROP COLUMN title;
DROP FUNCTION guard_curriculum();
DROP FUNCTION owns_child(uuid);
DROP TABLE child_profile;
DROP FUNCTION guard_child_profile();

-- Parents may also plan their own lessons before review; these stay private.
-- A calendar holds more than a list did, so the limit grows.
CREATE OR REPLACE FUNCTION guard_curriculum_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE parent text; label text;
BEGIN
 SELECT c.parent_id INTO parent FROM curriculum c WHERE c.id=NEW.curriculum_id FOR UPDATE OF c;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-'position'-'lesson_revision_id'-'path_revision_id'-'title') IS DISTINCT FROM (to_jsonb(OLD)-'position'-'lesson_revision_id'-'path_revision_id'-'title') THEN RAISE EXCEPTION 'Only the order or version of a plan item can change' USING ERRCODE='23514'; END IF;
  IF NEW.lesson_revision_id IS NOT DISTINCT FROM OLD.lesson_revision_id AND NEW.path_revision_id IS NOT DISTINCT FROM OLD.path_revision_id THEN
   IF NEW.title IS DISTINCT FROM OLD.title THEN RAISE EXCEPTION 'The title follows the version' USING ERRCODE='23514'; END IF;
   RETURN NEW;
  END IF;
  IF parent IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Update only your own plans' USING ERRCODE='42501'; END IF;
  IF NEW.lesson_revision_id IS NOT NULL THEN
   SELECT n.title INTO label FROM lesson_revision n JOIN lesson_revision o ON o.id=OLD.lesson_revision_id WHERE n.id=NEW.lesson_revision_id AND n.lesson_id=OLD.lesson_id AND n.revision_number>o.revision_number AND n.status='approved' AND n.visibility='public';
  ELSE
   SELECT r.title INTO label FROM path_revision r JOIN path_revision o ON o.id=OLD.path_revision_id JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.path_revision_id AND r.path_id=OLD.path_id AND r.revision_number>o.revision_number AND (
    (p.kind='parent' AND p.owner_id=parent AND r.sealed_at IS NOT NULL AND p.removed_at IS NULL)
    OR (r.status='approved' AND r.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public'))));
  END IF;
  IF label IS NULL THEN RAISE EXCEPTION 'rootnest:no-update' USING ERRCODE='23514'; END IF;
  NEW.title=label;RETURN NEW;
 END IF;
 IF parent IS NULL OR parent IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Plan only in your own calendar' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM curriculum_entry WHERE curriculum_id=NEW.curriculum_id)>=300 THEN RAISE EXCEPTION 'rootnest:entry-limit' USING ERRCODE='23514'; END IF;
 IF NEW.lesson_revision_id IS NOT NULL THEN
  SELECT r.title INTO label FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=NEW.lesson_revision_id AND r.lesson_id=NEW.lesson_id AND ((r.status='approved' AND r.visibility='public') OR (l.owner_id=parent AND r.status<>'withdrawn'));
 ELSE
  SELECT r.title INTO label FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.path_revision_id AND r.path_id=NEW.path_id AND (
   (p.kind='parent' AND p.owner_id=parent AND r.sealed_at IS NOT NULL AND p.removed_at IS NULL)
   OR (r.status='approved' AND r.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public'))));
 END IF;
 IF label IS NULL THEN RAISE EXCEPTION 'rootnest:unavailable' USING ERRCODE='23514'; END IF;
 NEW.title=label;NEW.added_at=now();
 RETURN NEW;
END $$;
-- A completion is for the current version. A parent may also finish their own unreviewed lesson.
CREATE OR REPLACE FUNCTION guard_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a assigned_lesson;
BEGIN
 SELECT * INTO a FROM assigned_lesson WHERE id=NEW.assignment_id FOR UPDATE;
 IF a.id IS NULL OR a.retired_at IS NOT NULL THEN RAISE EXCEPTION 'This lesson is no longer in the plan' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=a.lesson_revision_id AND (r.status='approved' OR (l.owner_id=app_actor() AND r.status<>'withdrawn'))) THEN RAISE EXCEPTION 'rootnest:unavailable' USING ERRCODE='23514'; END IF;
 NEW.lesson_revision_id=a.lesson_revision_id;NEW.completed_at=now();
 RETURN NEW;
END $$;
-- Dates are the only part of an assignment a parent changes directly.
CREATE FUNCTION schedule_assignment(target uuid,moment timestamp) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT owns_assignment(target) THEN RAISE EXCEPTION 'Update only your own plans' USING ERRCODE='42501'; END IF;
 UPDATE assigned_lesson SET scheduled_for=moment WHERE id=target AND retired_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION schedule_assignment(uuid,timestamp) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION schedule_assignment(uuid,timestamp) TO rootnest_content;

CREATE OR REPLACE FUNCTION saved_lesson_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision r WHERE r.id=target AND r.status='approved' AND
  (EXISTS(SELECT FROM saved_lesson b WHERE b.user_id=app_actor() AND b.revision_id=r.id)
   OR EXISTS(SELECT FROM saved_path b JOIN path_revision p ON p.id=b.revision_id JOIN path_item i ON i.path_revision_id=p.id
     WHERE b.user_id=app_actor() AND p.status='approved' AND i.lesson_revision_id=r.id)
   OR EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id JOIN learning_path lp ON lp.id=p.path_id
     WHERE lp.owner_id=app_actor() AND lp.kind='parent' AND i.lesson_revision_id=r.id)
   OR EXISTS(SELECT FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id
     WHERE c.parent_id=app_actor() AND (e.lesson_revision_id=r.id OR EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id
       WHERE i.path_revision_id=e.path_revision_id AND i.lesson_revision_id=r.id AND p.status IN ('approved','draft'))))
   OR EXISTS(SELECT FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id JOIN curriculum c ON c.id=e.curriculum_id
     WHERE c.parent_id=app_actor() AND a.lesson_revision_id=r.id)))
$$;
CREATE OR REPLACE FUNCTION saved_path_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND r.status='approved' AND
  (EXISTS(SELECT FROM saved_path b WHERE b.user_id=app_actor() AND b.revision_id=r.id)
   OR EXISTS(SELECT FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id WHERE c.parent_id=app_actor() AND e.path_revision_id=r.id)))
$$;
-- The plan goes first, so its pinned references never block erasure.
CREATE OR REPLACE FUNCTION erase_parent_private_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM set_config('rootnest.erasing_user',OLD.id,true);
 DELETE FROM curriculum WHERE parent_id=OLD.id;
 UPDATE path_revision SET visibility='private' WHERE visibility='public' AND path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id AND kind='parent');
 DELETE FROM path_revision r WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_path b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM curriculum_entry e WHERE e.path_revision_id=r.id);
 DELETE FROM learning_path WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM path_revision WHERE path_id=learning_path.id);
 DELETE FROM lesson_revision r WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_lesson b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM path_item i WHERE i.lesson_revision_id=r.id)
 AND NOT EXISTS(SELECT FROM curriculum_entry e WHERE e.lesson_revision_id=r.id)
 AND NOT EXISTS(SELECT FROM assigned_lesson a WHERE a.lesson_revision_id=r.id) AND NOT EXISTS(SELECT FROM lesson_completion c WHERE c.lesson_revision_id=r.id);
 DELETE FROM lesson WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM lesson_revision WHERE lesson_id=lesson.id);
 DELETE FROM auth_verification WHERE value=OLD.id OR identifier=OLD.email;
 PERFORM set_config('rootnest.erasing_user','',true);RETURN OLD;
END $$;
