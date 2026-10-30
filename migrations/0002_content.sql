DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='rootnest_content') THEN
    CREATE ROLE rootnest_content NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
CREATE TYPE content_status AS ENUM('draft','pending','approved','rejected','withdrawn');
CREATE TYPE content_visibility AS ENUM('private','public');
CREATE TYPE asset_role AS ENUM('illustration','printable_image','preview','pdf','audio');
CREATE TABLE subject (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT ''
);
CREATE TABLE topic (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id text NOT NULL REFERENCES subject(id),
  slug text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  UNIQUE(subject_id,slug)
);
CREATE TABLE lesson (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  primary_topic_id uuid NOT NULL REFERENCES topic(id),
  origin text NOT NULL DEFAULT 'human' CHECK(origin IN ('human','ai','platform')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_owner ON lesson(owner_id);
CREATE TABLE lesson_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES lesson(id) ON DELETE CASCADE,
  revision_number integer NOT NULL CHECK(revision_number>0),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL DEFAULT '',
  age_min smallint NOT NULL CHECK(age_min BETWEEN 3 AND 13),
  age_max smallint NOT NULL CHECK(age_max BETWEEN 3 AND 13 AND age_max>=age_min),
  difficulty text NOT NULL DEFAULT 'introductory' CHECK(difficulty IN ('introductory','developing','challenging')),
  objectives jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(objectives)='array'),
  parent_guidance text NOT NULL DEFAULT '',
  answers jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(answers)='array'),
  status content_status NOT NULL DEFAULT 'draft',
  visibility content_visibility NOT NULL DEFAULT 'private',
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(lesson_id,revision_number),
  UNIQUE(id,lesson_id),
  CHECK(visibility='private' OR status IN ('approved','withdrawn'))
);
CREATE INDEX lesson_revision_public ON lesson_revision(lesson_id) WHERE status='approved' AND visibility='public';
CREATE TABLE lesson_page (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid NOT NULL REFERENCES lesson_revision(id) ON DELETE CASCADE,
  page_number smallint NOT NULL CHECK(page_number IN (1,2)),
  page_type text NOT NULL DEFAULT 'activity',
  orientation text NOT NULL DEFAULT 'portrait' CHECK(orientation IN ('portrait','landscape')),
  content jsonb NOT NULL CHECK(jsonb_typeof(content)='object' AND jsonb_typeof(content->'blocks')='array'),
  UNIQUE(revision_id,page_number)
);
CREATE TABLE learning_path (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  subject_id text NOT NULL REFERENCES subject(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX learning_path_owner ON learning_path(owner_id);
CREATE TABLE path_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path_id uuid NOT NULL REFERENCES learning_path(id) ON DELETE CASCADE,
  revision_number integer NOT NULL CHECK(revision_number>0),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL DEFAULT '',
  age_min smallint NOT NULL CHECK(age_min BETWEEN 3 AND 13),
  age_max smallint NOT NULL CHECK(age_max BETWEEN 3 AND 13 AND age_max>=age_min),
  status content_status NOT NULL DEFAULT 'draft',
  visibility content_visibility NOT NULL DEFAULT 'private',
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(path_id,revision_number),
  CHECK(visibility='private' OR status IN ('approved','withdrawn'))
);
CREATE TABLE path_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path_revision_id uuid NOT NULL REFERENCES path_revision(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL,
  lesson_revision_id uuid NOT NULL,
  position integer NOT NULL CHECK(position>0),
  FOREIGN KEY(lesson_revision_id,lesson_id) REFERENCES lesson_revision(id,lesson_id),
  UNIQUE(path_revision_id,position),
  UNIQUE(path_revision_id,lesson_id)
);
CREATE INDEX path_item_lesson_revision ON path_item(lesson_revision_id);

CREATE FUNCTION app_actor() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('rootnest.user_id',true),'') $$;
CREATE FUNCTION app_can_review() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM app_profile WHERE user_id=app_actor() AND role IN ('moderator','admin'))
$$;
CREATE FUNCTION app_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM app_profile WHERE user_id=app_actor() AND role='admin')
$$;
CREATE FUNCTION owns_lesson(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM lesson WHERE id=target AND owner_id=app_actor())
$$;
CREATE FUNCTION owns_path(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM learning_path WHERE id=target AND owner_id=app_actor())
$$;
CREATE FUNCTION can_read_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR app_can_review() OR (visibility='public' AND status='approved')))
$$;
CREATE FUNCTION can_read_lesson(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT owns_lesson(target) OR app_can_review() OR EXISTS(SELECT FROM lesson_revision WHERE lesson_id=target AND visibility='public' AND status='approved')
$$;
CREATE FUNCTION can_read_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND (owns_path(r.path_id) OR app_can_review() OR (r.visibility='public' AND r.status='approved' AND NOT EXISTS(
    SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')
  ))))
$$;
CREATE FUNCTION can_read_path(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT owns_path(target) OR app_can_review() OR EXISTS(SELECT FROM path_revision WHERE path_id=target AND can_read_path_revision(id))
$$;
CREATE FUNCTION can_edit_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR app_can_review()))
$$;
CREATE FUNCTION can_edit_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM path_revision WHERE id=target AND (owns_path(path_id) OR app_can_review()))
$$;

CREATE FUNCTION guard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer; first_position integer; last_position integer;
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.approved_at IS NOT NULL THEN RAISE EXCEPTION 'Approved revisions cannot be deleted' USING ERRCODE='23514'; END IF;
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
  IF NEW.status='approved' AND (TG_OP='INSERT' OR OLD.status<>'approved') THEN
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
CREATE TRIGGER guard_lesson_revision BEFORE INSERT OR UPDATE OR DELETE ON lesson_revision FOR EACH ROW EXECUTE FUNCTION guard_revision();
CREATE TRIGGER guard_path_revision BEFORE INSERT OR UPDATE OR DELETE ON path_revision FOR EACH ROW EXECUTE FUNCTION guard_revision();
CREATE FUNCTION guard_revision_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; frozen timestamptz;
BEGIN
  IF TG_TABLE_NAME='lesson_page' THEN
    target=CASE WHEN TG_OP='DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
    IF TG_OP='UPDATE' AND NEW.revision_id<>OLD.revision_id THEN RAISE EXCEPTION 'Cannot move pages between revisions' USING ERRCODE='23514'; END IF;
    SELECT approved_at INTO frozen FROM lesson_revision WHERE id=target FOR UPDATE;
  ELSE
    target=CASE WHEN TG_OP='DELETE' THEN OLD.path_revision_id ELSE NEW.path_revision_id END;
    IF TG_OP='UPDATE' AND NEW.path_revision_id<>OLD.path_revision_id THEN RAISE EXCEPTION 'Cannot move items between revisions' USING ERRCODE='23514'; END IF;
    SELECT approved_at INTO frozen FROM path_revision WHERE id=target FOR UPDATE;
  END IF;
  IF frozen IS NOT NULL THEN RAISE EXCEPTION 'Approved revision children are immutable' USING ERRCODE='23514'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER guard_lesson_page BEFORE INSERT OR UPDATE OR DELETE ON lesson_page FOR EACH ROW EXECUTE FUNCTION guard_revision_child();
CREATE TRIGGER guard_path_item BEFORE INSERT OR UPDATE OR DELETE ON path_item FOR EACH ROW EXECUTE FUNCTION guard_revision_child();

ALTER TABLE subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE topic ENABLE ROW LEVEL SECURITY;
CREATE POLICY subject_read ON subject FOR SELECT TO rootnest_content USING(true);
CREATE POLICY subject_write ON subject FOR ALL TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
CREATE POLICY topic_read ON topic FOR SELECT TO rootnest_content USING(true);
CREATE POLICY topic_write ON topic FOR ALL TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
ALTER TABLE lesson ENABLE ROW LEVEL SECURITY;
CREATE POLICY lesson_read ON lesson FOR SELECT TO rootnest_content USING(can_read_lesson(id));
CREATE POLICY lesson_insert ON lesson FOR INSERT TO rootnest_content WITH CHECK(owner_id=app_actor() OR app_is_admin());
CREATE POLICY lesson_update ON lesson FOR UPDATE TO rootnest_content USING(owns_lesson(id) OR app_can_review()) WITH CHECK(owner_id=app_actor() OR app_can_review());
CREATE POLICY lesson_delete ON lesson FOR DELETE TO rootnest_content USING(owns_lesson(id) OR app_is_admin());
ALTER TABLE lesson_revision ENABLE ROW LEVEL SECURITY;
CREATE POLICY lesson_revision_read ON lesson_revision FOR SELECT TO rootnest_content USING(can_read_lesson_revision(id));
CREATE POLICY lesson_revision_write ON lesson_revision FOR ALL TO rootnest_content USING(owns_lesson(lesson_id) OR app_can_review()) WITH CHECK(owns_lesson(lesson_id) OR app_can_review());
ALTER TABLE lesson_page ENABLE ROW LEVEL SECURITY;
CREATE POLICY lesson_page_read ON lesson_page FOR SELECT TO rootnest_content USING(can_read_lesson_revision(revision_id));
CREATE POLICY lesson_page_write ON lesson_page FOR ALL TO rootnest_content USING(can_edit_lesson_revision(revision_id)) WITH CHECK(can_edit_lesson_revision(revision_id));
ALTER TABLE learning_path ENABLE ROW LEVEL SECURITY;
CREATE POLICY path_read ON learning_path FOR SELECT TO rootnest_content USING(can_read_path(id));
CREATE POLICY path_insert ON learning_path FOR INSERT TO rootnest_content WITH CHECK(owner_id=app_actor() OR app_is_admin());
CREATE POLICY path_update ON learning_path FOR UPDATE TO rootnest_content USING(owns_path(id) OR app_can_review()) WITH CHECK(owner_id=app_actor() OR app_can_review());
CREATE POLICY path_delete ON learning_path FOR DELETE TO rootnest_content USING(owns_path(id) OR app_is_admin());
ALTER TABLE path_revision ENABLE ROW LEVEL SECURITY;
CREATE POLICY path_revision_read ON path_revision FOR SELECT TO rootnest_content USING(can_read_path_revision(id));
CREATE POLICY path_revision_write ON path_revision FOR ALL TO rootnest_content USING(owns_path(path_id) OR app_can_review()) WITH CHECK(owns_path(path_id) OR app_can_review());
ALTER TABLE path_item ENABLE ROW LEVEL SECURITY;
CREATE POLICY path_item_read ON path_item FOR SELECT TO rootnest_content USING(can_read_path_revision(path_revision_id));
CREATE POLICY path_item_write ON path_item FOR ALL TO rootnest_content USING(can_edit_path_revision(path_revision_id)) WITH CHECK(can_edit_path_revision(path_revision_id) AND can_read_lesson_revision(lesson_revision_id));

GRANT USAGE ON SCHEMA public TO rootnest_content;
GRANT SELECT,INSERT,UPDATE,DELETE ON subject,topic,lesson,lesson_revision,lesson_page,learning_path,path_revision,path_item TO rootnest_content;
