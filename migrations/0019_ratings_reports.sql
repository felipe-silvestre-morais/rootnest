-- Spec 14: one rating per account and resource, screened comments, moderation and content reports.
CREATE TABLE resource_review (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
 lesson_id uuid REFERENCES lesson(id) ON DELETE CASCADE,
 path_id uuid REFERENCES learning_path(id) ON DELETE CASCADE,
 revision_id uuid NOT NULL,
 rating smallint NOT NULL CHECK(rating BETWEEN 1 AND 5),
 comment text NOT NULL DEFAULT '' CHECK(length(comment)<=1000),
 state text NOT NULL DEFAULT 'visible' CHECK(state IN ('visible','held','hidden')),
 moderation_note text NOT NULL DEFAULT '' CHECK(length(moderation_note)<=1000),
 moderated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
 moderated_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(lesson_id,path_id)=1)
);
CREATE UNIQUE INDEX resource_review_lesson_once ON resource_review(user_id,lesson_id) WHERE lesson_id IS NOT NULL;
CREATE UNIQUE INDEX resource_review_path_once ON resource_review(user_id,path_id) WHERE path_id IS NOT NULL;
CREATE INDEX resource_review_lesson ON resource_review(lesson_id,created_at DESC) WHERE lesson_id IS NOT NULL;
CREATE INDEX resource_review_path ON resource_review(path_id,created_at DESC) WHERE path_id IS NOT NULL;
CREATE INDEX resource_review_held ON resource_review(created_at) WHERE state='held';

-- Comments with links, contact details or listed offensive words wait for a moderator.
CREATE FUNCTION review_text_flagged(body text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT body ~* '(https?://|www\.|\m[a-z0-9-]+\.(com|net|org|io|co|uk|app|ly|me|info|biz|xyz)\M)'
  OR body ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
  OR body ~ '\+?[0-9][0-9 ().-]{7,}[0-9]'
  OR body ~* '\m(fuck|shit|bitch|bastard|cunt|dickhead|wank|twat|slut|whore|retard|nazi)[a-z]*\M'
$$;

CREATE FUNCTION guard_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE changed boolean;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.user_id,NEW.lesson_id,NEW.path_id,NEW.created_at) IS DISTINCT FROM (OLD.user_id,OLD.lesson_id,OLD.path_id,OLD.created_at) THEN
  RAISE EXCEPTION 'Reviews keep their author and resource' USING ERRCODE='42501';
 END IF;
 changed=TG_OP='INSERT' OR (NEW.rating,NEW.comment,NEW.revision_id) IS DISTINCT FROM (OLD.rating,OLD.comment,OLD.revision_id);
 IF changed THEN
  IF NEW.user_id IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Write only your own review' USING ERRCODE='42501'; END IF;
  IF NEW.lesson_id IS NOT NULL THEN
   IF owns_lesson(NEW.lesson_id) THEN RAISE EXCEPTION 'entrello:self-rating' USING ERRCODE='42501'; END IF;
   IF NOT EXISTS(SELECT FROM lesson_revision WHERE id=NEW.revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND can_read_lesson_revision(id)) THEN
    RAISE EXCEPTION 'Only published lessons can be rated' USING ERRCODE='23514';
   END IF;
  ELSE
   IF owns_path(NEW.path_id) THEN RAISE EXCEPTION 'entrello:self-rating' USING ERRCODE='42501'; END IF;
   IF NOT EXISTS(SELECT FROM path_revision WHERE id=NEW.revision_id AND path_id=NEW.path_id AND status='approved' AND can_read_path_revision(id)) THEN
    RAISE EXCEPTION 'Only published paths can be rated' USING ERRCODE='23514';
   END IF;
  END IF;
  NEW.comment=btrim(NEW.comment);
  -- A hidden comment that is edited goes back to a moderator.
  NEW.state=CASE WHEN NEW.comment<>'' AND (review_text_flagged(NEW.comment) OR (TG_OP='UPDATE' AND OLD.state='hidden')) THEN 'held' ELSE 'visible' END;
  NEW.moderation_note='';NEW.moderated_by=NULL;NEW.moderated_at=NULL;NEW.updated_at=now();
 ELSIF (NEW.state,NEW.moderation_note) IS DISTINCT FROM (OLD.state,OLD.moderation_note) THEN
  IF NOT app_can_review() THEN RAISE EXCEPTION 'Only moderators change review visibility' USING ERRCODE='42501'; END IF;
  IF NEW.state='hidden' AND length(btrim(NEW.moderation_note))<5 THEN RAISE EXCEPTION 'Explain why the review is hidden' USING ERRCODE='23514'; END IF;
  NEW.moderated_by=app_actor();NEW.moderated_at=now();
 ELSE
  -- Only a deleted moderator account may clear moderated_by; nothing else is writable.
  NEW.moderated_at=OLD.moderated_at;NEW.updated_at=OLD.updated_at;
  IF NEW.moderated_by IS NOT NULL THEN NEW.moderated_by=OLD.moderated_by; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_guard BEFORE INSERT OR UPDATE ON resource_review FOR EACH ROW EXECUTE FUNCTION guard_review();

ALTER TABLE resource_review ENABLE ROW LEVEL SECURITY;
CREATE POLICY review_read ON resource_review FOR SELECT TO entrello_content USING(user_id=app_actor() OR app_can_review() OR
 (state='visible' AND (lesson_id IS NOT NULL AND can_read_lesson(lesson_id) OR path_id IS NOT NULL AND can_read_path(path_id))));
CREATE POLICY review_insert ON resource_review FOR INSERT TO entrello_content WITH CHECK(user_id=app_actor());
CREATE POLICY review_update ON resource_review FOR UPDATE TO entrello_content USING(user_id=app_actor() OR app_can_review()) WITH CHECK(user_id=app_actor() OR app_can_review());
CREATE POLICY review_delete ON resource_review FOR DELETE TO entrello_content USING(user_id=app_actor());
GRANT SELECT,INSERT,UPDATE,DELETE ON resource_review TO entrello_content;

-- Held stars count; hidden reviews do not. Readable resources only.
CREATE FUNCTION rating_summary(kind text,target uuid) RETURNS TABLE(average numeric,total integer,stars integer[]) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT round(avg(rating)::numeric,1),count(*)::int,
  ARRAY[count(*) FILTER(WHERE rating=1),count(*) FILTER(WHERE rating=2),count(*) FILTER(WHERE rating=3),count(*) FILTER(WHERE rating=4),count(*) FILTER(WHERE rating=5)]::int[]
 FROM resource_review WHERE state<>'hidden' AND CASE WHEN kind='lesson' THEN lesson_id=target ELSE path_id=target END
  AND (SELECT CASE WHEN kind='lesson' THEN can_read_lesson(target) ELSE can_read_path(target) END)
$$;
REVOKE ALL ON FUNCTION rating_summary(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rating_summary(text,uuid) TO entrello_content;

CREATE TABLE content_report (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reporter_id text REFERENCES auth_user(id) ON DELETE SET NULL,
 lesson_id uuid REFERENCES lesson(id) ON DELETE CASCADE,
 lesson_revision_id uuid REFERENCES lesson_revision(id) ON DELETE SET NULL,
 path_id uuid REFERENCES learning_path(id) ON DELETE CASCADE,
 path_revision_id uuid REFERENCES path_revision(id) ON DELETE SET NULL,
 review_id uuid REFERENCES resource_review(id) ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('factual','age','inappropriate','safety','rights','print','abusive','personal','spam','other')),
 details text NOT NULL DEFAULT '' CHECK(length(details)<=2000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
 resolution text NOT NULL DEFAULT '' CHECK(length(resolution)<=2000),
 resolved_by text REFERENCES auth_user(id) ON DELETE SET NULL,
 resolved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(lesson_id,path_id,review_id)=1),
 CHECK(review_id IS NULL AND category<>ALL('{abusive,personal,spam}') OR review_id IS NOT NULL AND category=ANY('{abusive,personal,spam,other}')),
 CHECK(category<>'other' OR length(btrim(details))>=5)
);
CREATE UNIQUE INDEX content_report_open_once ON content_report(reporter_id,coalesce(lesson_id,path_id,review_id)) WHERE status='open';
CREATE INDEX content_report_queue ON content_report(created_at DESC) WHERE status='open';

CREATE FUNCTION guard_report() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.reporter_id IS NULL OR NEW.reporter_id IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Report as yourself' USING ERRCODE='42501'; END IF;
  IF NEW.status<>'open' OR NEW.resolution<>'' OR NEW.resolved_by IS NOT NULL OR NEW.resolved_at IS NOT NULL THEN RAISE EXCEPTION 'New reports start open' USING ERRCODE='42501'; END IF;
  IF NEW.lesson_id IS NOT NULL AND NOT EXISTS(SELECT FROM lesson_revision WHERE id=NEW.lesson_revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND can_read_lesson_revision(id))
  OR NEW.path_id IS NOT NULL AND NOT EXISTS(SELECT FROM path_revision WHERE id=NEW.path_revision_id AND path_id=NEW.path_id AND status='approved' AND can_read_path_revision(id))
  OR NEW.review_id IS NOT NULL AND NOT EXISTS(SELECT FROM resource_review r WHERE r.id=NEW.review_id AND r.state='visible' AND r.user_id<>app_actor()
   AND (r.lesson_id IS NOT NULL AND can_read_lesson(r.lesson_id) OR r.path_id IS NOT NULL AND can_read_path(r.path_id))) THEN
   RAISE EXCEPTION 'Only content you can see can be reported' USING ERRCODE='23514';
  END IF;
  NEW.details=btrim(NEW.details);NEW.created_at=now();RETURN NEW;
 END IF;
 -- Deleting an account or revision only clears links.
 IF (to_jsonb(NEW)-'reporter_id'-'lesson_revision_id'-'path_revision_id'-'resolved_by') IS NOT DISTINCT FROM (to_jsonb(OLD)-'reporter_id'-'lesson_revision_id'-'path_revision_id'-'resolved_by')
  AND (NEW.reporter_id IS NULL OR NEW.reporter_id=OLD.reporter_id) AND (NEW.lesson_revision_id IS NULL OR NEW.lesson_revision_id=OLD.lesson_revision_id)
  AND (NEW.path_revision_id IS NULL OR NEW.path_revision_id=OLD.path_revision_id) AND (NEW.resolved_by IS NULL OR NEW.resolved_by=OLD.resolved_by) THEN RETURN NEW; END IF;
 IF NOT app_can_review() THEN RAISE EXCEPTION 'Only moderators decide reports' USING ERRCODE='42501'; END IF;
 IF OLD.status<>'open' OR NEW.status NOT IN ('resolved','dismissed') THEN RAISE EXCEPTION 'This report has already been decided' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-'status'-'resolution'-'resolved_by'-'resolved_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'resolution'-'resolved_by'-'resolved_at') THEN RAISE EXCEPTION 'Reports keep what was reported' USING ERRCODE='42501'; END IF;
 IF length(btrim(NEW.resolution))<5 THEN RAISE EXCEPTION 'Add a short note about the decision' USING ERRCODE='23514'; END IF;
 NEW.resolution=btrim(NEW.resolution);NEW.resolved_by=app_actor();NEW.resolved_at=now();RETURN NEW;
END $$;
CREATE TRIGGER report_guard BEFORE INSERT OR UPDATE ON content_report FOR EACH ROW EXECUTE FUNCTION guard_report();
ALTER TABLE content_report ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_read ON content_report FOR SELECT TO entrello_content USING(reporter_id=app_actor() OR app_can_review());
CREATE POLICY report_insert ON content_report FOR INSERT TO entrello_content WITH CHECK(reporter_id=app_actor());
CREATE POLICY report_decide ON content_report FOR UPDATE TO entrello_content USING(app_can_review()) WITH CHECK(app_can_review());
GRANT SELECT,INSERT,UPDATE ON content_report TO entrello_content;
