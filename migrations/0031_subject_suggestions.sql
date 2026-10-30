-- Parents suggest new subjects; administrators add them (subject and topic writes
-- were already administrator-only, migration 0002) or decline with a note.
CREATE TABLE subject_suggestion (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text REFERENCES auth_user(id) ON DELETE SET NULL,
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 2 AND 60 AND name=btrim(name) AND name !~ '[[:cntrl:]]'),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500 AND note !~ '[\x00-\x08\x0b\x0c\x0e-\x1f]'),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','added','declined')),
 subject_id text REFERENCES subject(id) ON DELETE SET NULL,
 decision_note text NOT NULL DEFAULT '' CHECK(length(decision_note)<=500),
 decided_by text REFERENCES auth_user(id) ON DELETE SET NULL,
 decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'added' OR subject_id IS NOT NULL OR decided_at IS NOT NULL)
);
CREATE UNIQUE INDEX subject_suggestion_open ON subject_suggestion(user_id,lower(name)) WHERE status='open';
CREATE INDEX subject_suggestion_status ON subject_suggestion(status,created_at);
CREATE FUNCTION guard_subject_suggestion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.user_id IS DISTINCT FROM app_actor() OR NEW.status<>'open' OR NEW.subject_id IS NOT NULL OR NEW.decided_at IS NOT NULL OR NEW.decided_by IS NOT NULL OR NEW.decision_note<>'' THEN
   RAISE EXCEPTION 'Suggest subjects only for yourself' USING ERRCODE='42501';
  END IF;
  IF review_text_flagged(NEW.name||' '||NEW.note) THEN RAISE EXCEPTION 'rootnest:suggestion-text' USING ERRCODE='23514'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('rootnest:suggestions:'||NEW.user_id));
  IF (SELECT count(*) FROM subject_suggestion WHERE user_id=NEW.user_id AND status='open')>=10 THEN RAISE EXCEPTION 'rootnest:suggestion-limit' USING ERRCODE='23514'; END IF;
  NEW.created_at=now();RETURN NEW;
 END IF;
 -- Account erasure only unlinks the suggestion; every other change is an administrator's decision.
 IF (to_jsonb(NEW)-'user_id'-'decided_by') = (to_jsonb(OLD)-'user_id'-'decided_by') AND (NEW.user_id IS NULL OR NEW.user_id=OLD.user_id) AND (NEW.decided_by IS NULL OR NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by) THEN RETURN NEW; END IF;
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Only administrators decide subject suggestions' USING ERRCODE='42501'; END IF;
 IF OLD.status<>'open' OR NEW.status NOT IN ('added','declined') OR NEW.name<>OLD.name OR NEW.note<>OLD.note OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.created_at<>OLD.created_at THEN
  RAISE EXCEPTION 'A suggestion is decided once' USING ERRCODE='23514';
 END IF;
 IF NEW.status='added' AND NEW.subject_id IS NULL THEN RAISE EXCEPTION 'Link the subject that was added' USING ERRCODE='23514'; END IF;
 IF NEW.status='declined' THEN NEW.subject_id=NULL; END IF;
 NEW.decided_by=app_actor();NEW.decided_at=now();
 RETURN NEW;
END $$;
CREATE TRIGGER guard_subject_suggestion BEFORE INSERT OR UPDATE ON subject_suggestion FOR EACH ROW EXECUTE FUNCTION guard_subject_suggestion();
ALTER TABLE subject_suggestion ENABLE ROW LEVEL SECURITY;
CREATE POLICY suggestion_read ON subject_suggestion FOR SELECT TO rootnest_content USING(user_id=app_actor() OR app_is_admin());
CREATE POLICY suggestion_add ON subject_suggestion FOR INSERT TO rootnest_content WITH CHECK(user_id=app_actor());
CREATE POLICY suggestion_decide ON subject_suggestion FOR UPDATE TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
CREATE POLICY suggestion_withdraw ON subject_suggestion FOR DELETE TO rootnest_content USING(user_id=app_actor() AND status='open');
GRANT SELECT,INSERT,UPDATE,DELETE ON subject_suggestion TO rootnest_content;
