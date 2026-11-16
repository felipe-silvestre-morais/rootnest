-- Spec 20: parent-made lessons submitted for editorial review, the contribution
-- agreement that transfers rights on publication, and optional creator names.
ALTER TABLE lesson ADD COLUMN contributed boolean NOT NULL DEFAULT false;
CREATE INDEX lesson_contributed_owner ON lesson(owner_id) WHERE contributed;
CREATE FUNCTION guard_contributed_lesson() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF current_user='entrello_content' AND NOT app_is_admin() THEN
   NEW.contributed=true;
   IF NEW.origin<>'human' THEN RAISE EXCEPTION 'Parent lessons are made by people' USING ERRCODE='42501'; END IF;
   PERFORM pg_advisory_xact_lock(hashtext('entrello:lessons:'||coalesce(NEW.owner_id,'')));
   IF (SELECT count(*) FROM lesson WHERE owner_id=NEW.owner_id AND contributed)>=40 THEN RAISE EXCEPTION 'entrello:lesson-limit' USING ERRCODE='23514'; END IF;
  END IF;
 ELSIF NEW.contributed IS DISTINCT FROM OLD.contributed THEN RAISE EXCEPTION 'Contribution status is fixed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_contributed_lesson BEFORE INSERT OR UPDATE ON lesson FOR EACH ROW EXECUTE FUNCTION guard_contributed_lesson();
CREATE FUNCTION lesson_is_contributed(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT contributed FROM lesson WHERE id=target),false)
$$;

-- Accepted per revision, before submission. The account link is dropped on erasure;
-- the time and terms version remain as the record of the transfer.
CREATE TABLE contribution_agreement (
 revision_id uuid PRIMARY KEY REFERENCES lesson_revision(id) ON DELETE CASCADE,
 user_id text REFERENCES auth_user(id) ON DELETE SET NULL,
 terms_version text NOT NULL CHECK(terms_version='entrello-contribution-2026-10'),
 own_work boolean NOT NULL CHECK(own_work),
 rights_transfer boolean NOT NULL CHECK(rights_transfer),
 accepted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE contribution_agreement ENABLE ROW LEVEL SECURITY;
CREATE POLICY agreement_read ON contribution_agreement FOR SELECT TO entrello_content USING(user_id=app_actor() OR app_can_review());
CREATE POLICY agreement_add ON contribution_agreement FOR INSERT TO entrello_content WITH CHECK(user_id=app_actor() AND EXISTS(SELECT FROM lesson_revision r WHERE r.id=revision_id AND owns_lesson(r.lesson_id) AND r.status='draft'));
GRANT SELECT,INSERT ON contribution_agreement TO entrello_content;
CREATE FUNCTION guard_agreement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.user_id IS NOT NULL THEN RAISE EXCEPTION 'Agreements are a fixed record' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'user_id') IS DISTINCT FROM (to_jsonb(OLD)-'user_id') THEN RAISE EXCEPTION 'Agreements are a fixed record' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN NEW.accepted_at=now(); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_agreement BEFORE INSERT OR UPDATE ON contribution_agreement FOR EACH ROW EXECUTE FUNCTION guard_agreement();
CREATE FUNCTION require_contribution_agreement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.status='draft' AND NEW.status='pending' AND lesson_is_contributed(NEW.lesson_id) AND NOT EXISTS(SELECT FROM contribution_agreement WHERE revision_id=NEW.id) THEN
  RAISE EXCEPTION 'entrello:agreement-required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_contribution_agreement BEFORE UPDATE OF status ON lesson_revision FOR EACH ROW EXECUTE FUNCTION require_contribution_agreement();

-- Reviewers see a parent's lesson only once it has been submitted, and a parent's
-- images only when a submitted revision uses them.
CREATE FUNCTION reviewer_can_see_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_can_review() AND EXISTS(SELECT FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=target AND (NOT l.contributed OR r.status<>'draft' OR r.approved_at IS NOT NULL))
$$;
CREATE FUNCTION reviewer_can_see_asset(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_can_review() AND (EXISTS(SELECT FROM media_asset m JOIN app_profile p ON p.user_id=m.owner_id WHERE m.id=target AND p.role IN ('moderator','admin'))
  OR EXISTS(SELECT FROM revision_asset a WHERE a.asset_id=target AND reviewer_can_see_revision(a.revision_id)))
$$;
CREATE OR REPLACE FUNCTION can_read_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id) OR (visibility='public' AND status='approved') OR saved_lesson_access(id)))
$$;
CREATE OR REPLACE FUNCTION can_read_lesson(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT owns_lesson(target) OR EXISTS(SELECT FROM lesson_revision WHERE lesson_id=target AND (reviewer_can_see_revision(id) OR (visibility='public' AND status='approved') OR saved_lesson_access(id)))
$$;
CREATE OR REPLACE FUNCTION can_edit_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR reviewer_can_see_revision(id)))
$$;
CREATE OR REPLACE FUNCTION can_use_asset(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM media_asset WHERE id=target AND state='ready' AND (owner_id=app_actor() OR (app_can_review() AND (asset_is_public(id) OR reviewer_can_see_asset(id)))))
$$;
DROP POLICY lesson_revision_write ON lesson_revision;
CREATE POLICY lesson_revision_write ON lesson_revision FOR ALL TO entrello_content USING(owns_lesson(lesson_id) OR reviewer_can_see_revision(id)) WITH CHECK(owns_lesson(lesson_id) OR reviewer_can_see_revision(id));
DROP POLICY lesson_update ON lesson;
CREATE POLICY lesson_update ON lesson FOR UPDATE TO entrello_content USING(owns_lesson(id) OR (app_can_review() AND can_read_lesson(id))) WITH CHECK(owner_id=app_actor() OR app_can_review());
DROP POLICY media_read ON media_asset;
CREATE POLICY media_read ON media_asset FOR SELECT TO entrello_content USING(owner_id=app_actor() OR reviewer_can_see_asset(id) OR (state='ready' AND (asset_is_public(id) OR EXISTS(SELECT FROM revision_asset a WHERE a.asset_id=media_asset.id AND saved_lesson_access(a.revision_id)))));
DROP POLICY media_insert ON media_asset;
CREATE POLICY media_insert ON media_asset FOR INSERT TO entrello_content WITH CHECK(owner_id=app_actor());
DROP POLICY media_update ON media_asset;
CREATE POLICY media_update ON media_asset FOR UPDATE TO entrello_content USING(owner_id=app_actor() OR app_is_admin()) WITH CHECK(owner_id=app_actor() OR app_is_admin());
CREATE FUNCTION guard_media_quota() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM app_profile WHERE user_id=NEW.owner_id AND role IN ('moderator','admin')) THEN
  PERFORM pg_advisory_xact_lock(hashtext('entrello:media:'||coalesce(NEW.owner_id,'')));
  IF (SELECT count(*) FROM media_asset WHERE owner_id=NEW.owner_id)>=100 THEN RAISE EXCEPTION 'entrello:media-limit' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_media_quota BEFORE INSERT ON media_asset FOR EACH ROW EXECUTE FUNCTION guard_media_quota();
-- Editorial history about a parent's unsubmitted drafts stays with the parent.
DROP POLICY editorial_event_read ON editorial_event;
CREATE POLICY editorial_event_read ON editorial_event FOR SELECT TO entrello_content USING((lesson_id IS NOT NULL AND owns_lesson(lesson_id)) OR (app_can_review() AND (revision_id IS NULL OR reviewer_can_see_revision(revision_id) OR NOT lesson_is_contributed(lesson_id))));

-- Optional, public-only-when-chosen creator names.
CREATE TABLE creator_profile (
 user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 40 AND name=btrim(name) AND name !~ '[[:cntrl:]]'),
 slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=60),
 public boolean NOT NULL DEFAULT false,
 hidden_at timestamptz,
 hidden_reason text NOT NULL DEFAULT '' CHECK(length(hidden_reason)<=1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX creator_profile_name ON creator_profile(lower(name));
CREATE FUNCTION guard_creator_profile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF review_text_flagged(NEW.name) OR lower(regexp_replace(NEW.name,'[^a-zA-Z]','','g')) ~ '^(entrello|admin|administrator|moderator|editor|support|official|staff)' THEN RAISE EXCEPTION 'entrello:creator-name' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.user_id<>OLD.user_id OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'A creator name stays with its account' USING ERRCODE='42501'; END IF;
  IF (NEW.hidden_at,NEW.hidden_reason) IS DISTINCT FROM (OLD.hidden_at,OLD.hidden_reason) AND NOT app_can_review() THEN
   -- Choosing a new name is the parent's way back after a moderator hid the old one.
   IF NOT (NEW.hidden_at IS NULL AND NEW.name IS DISTINCT FROM OLD.name AND OLD.user_id=app_actor()) THEN RAISE EXCEPTION 'Only moderators hide creator names' USING ERRCODE='42501'; END IF;
  END IF;
 ELSIF NEW.hidden_at IS NOT NULL THEN RAISE EXCEPTION 'A new creator name starts visible to its owner only' USING ERRCODE='23514';
 END IF;
 NEW.updated_at=now();
 RETURN NEW;
END $$;
CREATE TRIGGER guard_creator_profile BEFORE INSERT OR UPDATE ON creator_profile FOR EACH ROW EXECUTE FUNCTION guard_creator_profile();
ALTER TABLE creator_profile ENABLE ROW LEVEL SECURITY;
CREATE POLICY creator_read ON creator_profile FOR SELECT TO entrello_content USING(user_id=app_actor() OR app_can_review() OR (public AND hidden_at IS NULL));
CREATE POLICY creator_own ON creator_profile FOR INSERT TO entrello_content WITH CHECK(user_id=app_actor());
CREATE POLICY creator_edit ON creator_profile FOR UPDATE TO entrello_content USING(user_id=app_actor()) WITH CHECK(user_id=app_actor());
CREATE POLICY creator_delete ON creator_profile FOR DELETE TO entrello_content USING(user_id=app_actor());
GRANT SELECT,INSERT,UPDATE,DELETE ON creator_profile TO entrello_content;
CREATE FUNCTION hide_creator(target text,reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT app_can_review() THEN RAISE EXCEPTION 'Only moderators hide creator names' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(reason,'')))<5 THEN RAISE EXCEPTION 'Add a reason' USING ERRCODE='23514'; END IF;
 UPDATE creator_profile SET hidden_at=now(),hidden_reason=btrim(reason) WHERE user_id=target;
 IF NOT FOUND THEN RAISE EXCEPTION 'This creator could not be found' USING ERRCODE='23503'; END IF;
END $$;
REVOKE ALL ON FUNCTION hide_creator(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hide_creator(text,text) TO entrello_content;
