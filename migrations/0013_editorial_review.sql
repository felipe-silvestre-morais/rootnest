-- Editorial review: verification sources, append-only decision history and enforced transitions for lessons.
CREATE TABLE revision_source (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid NOT NULL REFERENCES lesson_revision(id) ON DELETE CASCADE,
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
  url text NOT NULL DEFAULT '' CHECK(url='' OR (length(url) BETWEEN 11 AND 508 AND url ~ '^https://[^[:space:]]+$')),
  note text NOT NULL DEFAULT '' CHECK(length(note)<=600),
  added_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX revision_source_revision ON revision_source(revision_id);
-- Sources freeze with the revision they verify.
CREATE FUNCTION guard_revision_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; state content_status;
BEGIN
 target=CASE WHEN TG_OP='DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
 SELECT status INTO state FROM lesson_revision WHERE id=target;
 IF state IS NOT NULL AND state NOT IN ('draft','pending') THEN RAISE EXCEPTION 'Sources are frozen after a decision' USING ERRCODE='23514'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER revision_source_frozen BEFORE INSERT OR UPDATE OR DELETE ON revision_source FOR EACH ROW EXECUTE FUNCTION guard_revision_source();
ALTER TABLE revision_source ENABLE ROW LEVEL SECURITY;
CREATE POLICY revision_source_read ON revision_source FOR SELECT TO rootnest_content USING(can_read_lesson_revision(revision_id));
CREATE POLICY revision_source_write ON revision_source FOR ALL TO rootnest_content USING(can_edit_lesson_revision(revision_id)) WITH CHECK(can_edit_lesson_revision(revision_id));
GRANT SELECT,INSERT,DELETE ON revision_source TO rootnest_content;

CREATE TABLE editorial_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid REFERENCES lesson_revision(id) ON DELETE SET NULL,
  lesson_id uuid REFERENCES lesson(id) ON DELETE SET NULL,
  revision_number integer NOT NULL,
  title text NOT NULL,
  actor_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  action text NOT NULL CHECK(action IN ('submitted','returned','changes_requested','rejected','approved','published','unpublished','withdrawn','reinstated')),
  from_status content_status NOT NULL, to_status content_status NOT NULL,
  from_visibility content_visibility NOT NULL, to_visibility content_visibility NOT NULL,
  reason text NOT NULL DEFAULT '' CHECK(length(reason)<=2000),
  category text NOT NULL DEFAULT '' CHECK(category IN ('','safety','legal','factual','quality','other')),
  checklist jsonb NOT NULL DEFAULT '{}',
  sources jsonb NOT NULL DEFAULT '[]',
  self_review boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX editorial_event_lesson ON editorial_event(lesson_id,created_at);
CREATE INDEX editorial_event_recent ON editorial_event(created_at DESC);
-- Append-only: only erasure may clear references.
CREATE FUNCTION guard_editorial_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Editorial history is append-only' USING ERRCODE='42501'; END IF;
 IF (to_jsonb(NEW)-'revision_id'-'lesson_id'-'actor_id') IS DISTINCT FROM (to_jsonb(OLD)-'revision_id'-'lesson_id'-'actor_id')
   OR (NEW.revision_id IS NOT NULL AND NEW.revision_id IS DISTINCT FROM OLD.revision_id)
   OR (NEW.lesson_id IS NOT NULL AND NEW.lesson_id IS DISTINCT FROM OLD.lesson_id)
   OR (NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM OLD.actor_id) THEN
   RAISE EXCEPTION 'Editorial history is append-only' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER editorial_event_append_only BEFORE UPDATE OR DELETE ON editorial_event FOR EACH ROW EXECUTE FUNCTION guard_editorial_event();
ALTER TABLE editorial_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY editorial_event_read ON editorial_event FOR SELECT TO rootnest_content USING(app_can_review() OR (lesson_id IS NOT NULL AND owns_lesson(lesson_id)));
GRANT SELECT ON editorial_event TO rootnest_content;

-- The decision note travels with the transaction: set_config('rootnest.editorial', json, true).
CREATE FUNCTION editorial_note() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('rootnest.editorial',true),'')::jsonb,'{}'::jsonb) $$;
CREATE FUNCTION checklist_complete(checklist jsonb,ai boolean) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT bool_and(coalesce((checklist->>item)::boolean,false)) FROM unnest(ARRAY['facts','ageFit','content','safety','rights','print','guidance','accessibility']||CASE WHEN ai THEN ARRAY['aiChecked'] ELSE ARRAY[]::text[] END) AS item
$$;

CREATE FUNCTION guard_editorial_transition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE note jsonb=editorial_note(); reason text=btrim(coalesce(editorial_note()->>'reason','')); is_owner boolean; ai boolean;
BEGIN
 IF NEW.visibility IS DISTINCT FROM OLD.visibility THEN
   IF NOT app_can_review() THEN RAISE EXCEPTION 'Only reviewers change publication' USING ERRCODE='42501'; END IF;
   IF NEW.visibility='public' AND NEW.status<>'approved' THEN RAISE EXCEPTION 'Only approved revisions can be published' USING ERRCODE='23514'; END IF;
   IF NEW.visibility='private' AND NEW.status=OLD.status AND reason='' THEN RAISE EXCEPTION 'Unpublishing needs a reason' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 SELECT owns_lesson(NEW.lesson_id),l.origin='ai' INTO is_owner,ai FROM lesson l WHERE l.id=NEW.lesson_id;
 CASE
  WHEN OLD.status='draft' AND NEW.status='pending' THEN
   IF NOT (is_owner OR app_can_review()) THEN RAISE EXCEPTION 'Only the author can submit' USING ERRCODE='42501'; END IF;
  WHEN OLD.status='pending' AND NEW.status='draft' THEN
   IF NOT is_owner AND (NOT app_can_review() OR reason='') THEN RAISE EXCEPTION 'Requesting changes needs a reviewer and a reason' USING ERRCODE='23514'; END IF;
  WHEN OLD.status='pending' AND NEW.status='rejected' THEN
   IF NOT app_can_review() OR reason='' THEN RAISE EXCEPTION 'Rejection needs a reviewer and a reason' USING ERRCODE='23514'; END IF;
  WHEN OLD.status='pending' AND NEW.status='approved' THEN
   IF note->>'action' IS DISTINCT FROM 'approve' OR NOT checklist_complete(coalesce(note->'checklist','{}'),ai) THEN
     RAISE EXCEPTION 'Approval needs every checklist item confirmed' USING ERRCODE='23514'; END IF;
   IF NOT coalesce((note->'checklist'->>'noSourcesNeeded')::boolean,false) AND NOT EXISTS(SELECT FROM revision_source WHERE revision_id=NEW.id) THEN
     RAISE EXCEPTION 'Record a source or confirm the lesson makes no factual claims' USING ERRCODE='23514'; END IF;
   IF EXISTS(SELECT FROM lesson_page p LEFT JOIN media_asset m ON m.id=p.asset_id WHERE p.revision_id=NEW.id AND (p.asset_id IS NULL OR m.state<>'ready' OR btrim(p.alt_text)=''))
     OR jsonb_array_length(NEW.objectives)=0 THEN
     RAISE EXCEPTION 'Only complete image pages with descriptions and learning goals can be approved' USING ERRCODE='23514'; END IF;
  WHEN OLD.status='approved' AND NEW.status='withdrawn' THEN
   IF reason='' OR coalesce(note->>'category','') NOT IN ('safety','legal','factual','quality','other') THEN RAISE EXCEPTION 'Withdrawal needs a category and reason' USING ERRCODE='23514'; END IF;
  WHEN OLD.status='withdrawn' AND NEW.status='approved' THEN
   IF NOT app_is_admin() OR reason='' THEN RAISE EXCEPTION 'Reinstatement needs an administrator and a reason' USING ERRCODE='42501'; END IF;
  ELSE RAISE EXCEPTION 'This review step is not allowed' USING ERRCODE='23514';
 END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER editorial_transition BEFORE UPDATE OF status,visibility ON lesson_revision FOR EACH ROW EXECUTE FUNCTION guard_editorial_transition();
-- New revisions always start as private drafts; decisions happen through the workflow.
CREATE FUNCTION guard_new_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status<>'draft' OR NEW.visibility<>'private' THEN RAISE EXCEPTION 'New revisions start as private drafts' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER editorial_new_revision BEFORE INSERT ON lesson_revision FOR EACH ROW EXECUTE FUNCTION guard_new_revision();

CREATE FUNCTION log_editorial_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE decision jsonb=editorial_note(); action text; owner text;
BEGIN
 SELECT owner_id INTO owner FROM lesson WHERE id=NEW.lesson_id;
 action=CASE
  WHEN NEW.status<>OLD.status THEN CASE
    WHEN NEW.status='pending' THEN 'submitted'
    -- A reviewer who also wrote the lesson can still request changes; the decision note says which.
    WHEN NEW.status='draft' THEN CASE WHEN decision->>'action'='changes' OR app_actor() IS DISTINCT FROM owner THEN 'changes_requested' ELSE 'returned' END
    WHEN NEW.status='rejected' THEN 'rejected'
    WHEN NEW.status='withdrawn' THEN 'withdrawn'
    WHEN OLD.status='withdrawn' THEN 'reinstated'
    ELSE 'approved' END
  WHEN NEW.visibility='public' THEN 'published' ELSE 'unpublished' END;
 INSERT INTO editorial_event(revision_id,lesson_id,revision_number,title,actor_id,action,from_status,to_status,from_visibility,to_visibility,reason,category,checklist,sources,self_review)
 VALUES(NEW.id,NEW.lesson_id,NEW.revision_number,NEW.title,app_actor(),action,OLD.status,NEW.status,OLD.visibility,NEW.visibility,left(btrim(coalesce(decision->>'reason','')),2000),coalesce(decision->>'category',''),
   CASE WHEN action='approved' THEN coalesce(decision->'checklist','{}') ELSE '{}' END,
   CASE WHEN action='approved' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('title',s.title,'url',s.url,'note',s.note) ORDER BY s.created_at) FROM revision_source s WHERE s.revision_id=NEW.id),'[]') ELSE '[]' END,
   action IN ('approved','published') AND app_actor() IS NOT DISTINCT FROM owner);
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION log_editorial_event() FROM PUBLIC;
CREATE TRIGGER editorial_history AFTER UPDATE OF status,visibility ON lesson_revision FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status OR NEW.visibility IS DISTINCT FROM OLD.visibility) EXECUTE FUNCTION log_editorial_event();
