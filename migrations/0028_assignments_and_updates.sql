-- Spec 18: ordered assignments per plan entry and per-assignment progress.
-- Spec 19: explicit updates to newer revisions that keep past completion.
CREATE TABLE assigned_lesson (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 entry_id uuid NOT NULL REFERENCES curriculum_entry(id) ON DELETE CASCADE,
 position integer NOT NULL CHECK(position>0),
 lesson_id uuid NOT NULL,
 lesson_revision_id uuid NOT NULL,
 -- Set when a path update drops this lesson but a completion keeps it as history.
 retired_at timestamptz,
 -- "Do it again": completions before this moment no longer count as done.
 reopened_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(lesson_revision_id,lesson_id) REFERENCES lesson_revision(id,lesson_id),
 UNIQUE(entry_id,lesson_id)
);
CREATE INDEX assigned_lesson_revision ON assigned_lesson(lesson_revision_id);
CREATE TABLE lesson_completion (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assignment_id uuid NOT NULL REFERENCES assigned_lesson(id) ON DELETE CASCADE,
 lesson_revision_id uuid NOT NULL REFERENCES lesson_revision(id),
 completed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_completion_assignment ON lesson_completion(assignment_id,completed_at);
CREATE INDEX lesson_completion_revision ON lesson_completion(lesson_revision_id);

CREATE FUNCTION owns_assignment(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id JOIN curriculum c ON c.id=e.curriculum_id JOIN child_profile k ON k.id=c.child_id WHERE a.id=target AND k.parent_id=app_actor())
$$;
ALTER TABLE assigned_lesson ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_completion ENABLE ROW LEVEL SECURITY;
CREATE POLICY assigned_lesson_own ON assigned_lesson FOR SELECT TO entrello_content USING(owns_assignment(id));
CREATE POLICY lesson_completion_read ON lesson_completion FOR SELECT TO entrello_content USING(owns_assignment(assignment_id));
CREATE POLICY lesson_completion_add ON lesson_completion FOR INSERT TO entrello_content WITH CHECK(owns_assignment(assignment_id));
CREATE POLICY lesson_completion_undo ON lesson_completion FOR DELETE TO entrello_content USING(owns_assignment(assignment_id));
GRANT SELECT ON assigned_lesson TO entrello_content;
GRANT SELECT,INSERT,DELETE ON lesson_completion TO entrello_content;

-- A completion is for the assignment's current version, now, on an active assignment.
CREATE FUNCTION guard_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a assigned_lesson;
BEGIN
 SELECT * INTO a FROM assigned_lesson WHERE id=NEW.assignment_id FOR UPDATE;
 IF a.id IS NULL OR a.retired_at IS NOT NULL THEN RAISE EXCEPTION 'This lesson is no longer in the plan' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT FROM lesson_revision WHERE id=a.lesson_revision_id AND status='approved') THEN RAISE EXCEPTION 'entrello:unavailable' USING ERRCODE='23514'; END IF;
 NEW.lesson_revision_id=a.lesson_revision_id;NEW.completed_at=now();
 RETURN NEW;
END $$;
CREATE TRIGGER guard_completion BEFORE INSERT ON lesson_completion FOR EACH ROW EXECUTE FUNCTION guard_completion();

-- Assignments always follow their entry: created with it, and re-synced when the
-- entry moves to a newer revision.
CREATE FUNCTION materialise_assignments() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.lesson_id IS NOT NULL THEN
  INSERT INTO assigned_lesson(entry_id,position,lesson_id,lesson_revision_id) VALUES(NEW.id,1,NEW.lesson_id,NEW.lesson_revision_id);
 ELSE
  INSERT INTO assigned_lesson(entry_id,position,lesson_id,lesson_revision_id) SELECT NEW.id,i.position,i.lesson_id,i.lesson_revision_id FROM path_item i WHERE i.path_revision_id=NEW.path_revision_id;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER materialise_assignments AFTER INSERT ON curriculum_entry FOR EACH ROW EXECUTE FUNCTION materialise_assignments();
INSERT INTO assigned_lesson(entry_id,position,lesson_id,lesson_revision_id) SELECT e.id,1,e.lesson_id,e.lesson_revision_id FROM curriculum_entry e WHERE e.lesson_id IS NOT NULL;
INSERT INTO assigned_lesson(entry_id,position,lesson_id,lesson_revision_id) SELECT e.id,i.position,i.lesson_id,i.lesson_revision_id FROM curriculum_entry e JOIN path_item i ON i.path_revision_id=e.path_revision_id;

CREATE FUNCTION lesson_revision_number(target uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT revision_number FROM lesson_revision WHERE id=target $$;
CREATE FUNCTION sync_assignments() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE item record;
BEGIN
 IF NEW.lesson_id IS NOT NULL THEN
  UPDATE assigned_lesson SET lesson_revision_id=NEW.lesson_revision_id WHERE entry_id=NEW.id AND lesson_revision_number(lesson_revision_id)<lesson_revision_number(NEW.lesson_revision_id);
  RETURN NULL;
 END IF;
 FOR item IN SELECT lesson_id,lesson_revision_id,position FROM path_item WHERE path_revision_id=NEW.path_revision_id LOOP
  UPDATE assigned_lesson SET position=item.position,retired_at=NULL,
   lesson_revision_id=CASE WHEN lesson_revision_number(lesson_revision_id)>lesson_revision_number(item.lesson_revision_id) THEN lesson_revision_id ELSE item.lesson_revision_id END
   WHERE entry_id=NEW.id AND lesson_id=item.lesson_id;
  IF NOT FOUND THEN INSERT INTO assigned_lesson(entry_id,position,lesson_id,lesson_revision_id) VALUES(NEW.id,item.position,item.lesson_id,item.lesson_revision_id); END IF;
 END LOOP;
 DELETE FROM assigned_lesson a WHERE a.entry_id=NEW.id AND NOT EXISTS(SELECT FROM path_item i WHERE i.path_revision_id=NEW.path_revision_id AND i.lesson_id=a.lesson_id) AND NOT EXISTS(SELECT FROM lesson_completion c WHERE c.assignment_id=a.id);
 UPDATE assigned_lesson a SET retired_at=now() WHERE a.entry_id=NEW.id AND a.retired_at IS NULL AND NOT EXISTS(SELECT FROM path_item i WHERE i.path_revision_id=NEW.path_revision_id AND i.lesson_id=a.lesson_id);
 RETURN NULL;
END $$;
CREATE TRIGGER sync_assignments AFTER UPDATE OF lesson_revision_id,path_revision_id ON curriculum_entry FOR EACH ROW WHEN (NEW.lesson_revision_id IS DISTINCT FROM OLD.lesson_revision_id OR NEW.path_revision_id IS DISTINCT FROM OLD.path_revision_id) EXECUTE FUNCTION sync_assignments();

-- Entries: the order may change, or the revision may move forward to a newer
-- version of the same lesson or path that the parent could add today.
CREATE OR REPLACE FUNCTION guard_curriculum_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE parent text; label text;
BEGIN
 SELECT k.parent_id INTO parent FROM curriculum c JOIN child_profile k ON k.id=c.child_id WHERE c.id=NEW.curriculum_id FOR UPDATE OF c;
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
  IF label IS NULL THEN RAISE EXCEPTION 'entrello:no-update' USING ERRCODE='23514'; END IF;
  NEW.title=label;RETURN NEW;
 END IF;
 IF parent IS NULL OR parent IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Plan only for your own children' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM curriculum_entry WHERE curriculum_id=NEW.curriculum_id)>=100 THEN RAISE EXCEPTION 'entrello:entry-limit' USING ERRCODE='23514'; END IF;
 IF NEW.lesson_revision_id IS NOT NULL THEN
  SELECT title INTO label FROM lesson_revision WHERE id=NEW.lesson_revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND visibility='public';
 ELSE
  SELECT r.title INTO label FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.path_revision_id AND r.path_id=NEW.path_id AND (
   (p.kind='parent' AND p.owner_id=parent AND r.sealed_at IS NOT NULL AND p.removed_at IS NULL)
   OR (r.status='approved' AND r.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public'))));
 END IF;
 IF label IS NULL THEN RAISE EXCEPTION 'entrello:unavailable' USING ERRCODE='23514'; END IF;
 NEW.title=label;NEW.added_at=now();
 RETURN NEW;
END $$;

-- A single lesson inside a planned path may move to its newer published version.
CREATE FUNCTION update_assignment(target uuid,revision uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT owns_assignment(target) THEN RAISE EXCEPTION 'Update only your own plans' USING ERRCODE='42501'; END IF;
 UPDATE assigned_lesson a SET lesson_revision_id=n.id FROM lesson_revision n, lesson_revision o
  WHERE a.id=target AND a.retired_at IS NULL AND o.id=a.lesson_revision_id AND n.id=revision AND n.lesson_id=a.lesson_id AND n.revision_number>o.revision_number AND n.status='approved' AND n.visibility='public';
 IF NOT FOUND THEN RAISE EXCEPTION 'entrello:no-update' USING ERRCODE='23514'; END IF;
 UPDATE curriculum_entry e SET lesson_revision_id=revision FROM assigned_lesson a WHERE a.id=target AND e.id=a.entry_id AND e.lesson_id IS NOT NULL;
END $$;
CREATE FUNCTION reopen_assignment(target uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT owns_assignment(target) THEN RAISE EXCEPTION 'Update only your own plans' USING ERRCODE='42501'; END IF;
 UPDATE assigned_lesson SET reopened_at=now() WHERE id=target AND retired_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION update_assignment(uuid,uuid),reopen_assignment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_assignment(uuid,uuid),reopen_assignment(uuid) TO entrello_content;

-- Approved lessons stay readable through any of the parent's assignments, including
-- ones a lesson update moved beyond the path's pinned version.
CREATE OR REPLACE FUNCTION saved_lesson_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision r WHERE r.id=target AND r.status='approved' AND
  (EXISTS(SELECT FROM saved_lesson b WHERE b.user_id=app_actor() AND b.revision_id=r.id)
   OR EXISTS(SELECT FROM saved_path b JOIN path_revision p ON p.id=b.revision_id JOIN path_item i ON i.path_revision_id=p.id
     WHERE b.user_id=app_actor() AND p.status='approved' AND i.lesson_revision_id=r.id)
   OR EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id JOIN learning_path lp ON lp.id=p.path_id
     WHERE lp.owner_id=app_actor() AND lp.kind='parent' AND i.lesson_revision_id=r.id)
   OR EXISTS(SELECT FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id JOIN child_profile k ON k.id=c.child_id
     WHERE k.parent_id=app_actor() AND (e.lesson_revision_id=r.id OR EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id
       WHERE i.path_revision_id=e.path_revision_id AND i.lesson_revision_id=r.id AND p.status IN ('approved','draft'))))
   OR EXISTS(SELECT FROM assigned_lesson a JOIN curriculum_entry e ON e.id=a.entry_id JOIN curriculum c ON c.id=e.curriculum_id JOIN child_profile k ON k.id=c.child_id
     WHERE k.parent_id=app_actor() AND a.lesson_revision_id=r.id)))
$$;

-- Erasure keeps lesson revisions that another family's progress still refers to.
CREATE OR REPLACE FUNCTION erase_parent_private_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM set_config('entrello.erasing_user',OLD.id,true);
 DELETE FROM child_profile WHERE parent_id=OLD.id;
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
 PERFORM set_config('entrello.erasing_user','',true);RETURN OLD;
END $$;

ALTER TABLE funnel_daily DROP CONSTRAINT funnel_daily_event_check;
ALTER TABLE funnel_daily ADD CONSTRAINT funnel_daily_event_check CHECK(event IN ('explore_view','search','lesson_view','path_view','download','save','sign_up','rating','report','path_create','plan_add','path_share','lesson_done'));
