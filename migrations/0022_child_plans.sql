-- Spec 17: optional, minimal child profiles and simple plans. Only the parent
-- account can read them; reviewers and administrators have no access.
CREATE TABLE child_profile (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 parent_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
 nickname text NOT NULL CHECK(length(btrim(nickname)) BETWEEN 1 AND 40 AND nickname=btrim(nickname) AND nickname !~ '[[:cntrl:]]'),
 age smallint NOT NULL CHECK(age BETWEEN 3 AND 13),
 colour text NOT NULL DEFAULT 'blue' CHECK(colour IN ('blue','peach','sun','lavender','mint')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX child_profile_parent ON child_profile(parent_id);
CREATE TABLE curriculum (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 child_id uuid NOT NULL REFERENCES child_profile(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 80 AND title !~ '[[:cntrl:]]'),
 active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX curriculum_child ON curriculum(child_id);
CREATE UNIQUE INDEX curriculum_one_active ON curriculum(child_id) WHERE active;
-- Exactly one checked target: a lesson revision or a learning-path revision.
CREATE TABLE curriculum_entry (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 curriculum_id uuid NOT NULL REFERENCES curriculum(id) ON DELETE CASCADE,
 position integer NOT NULL CHECK(position>0),
 lesson_id uuid,
 lesson_revision_id uuid,
 path_id uuid,
 path_revision_id uuid,
 added_at timestamptz NOT NULL DEFAULT now(),
 CHECK((lesson_id IS NOT NULL AND lesson_revision_id IS NOT NULL AND path_id IS NULL AND path_revision_id IS NULL)
    OR (lesson_id IS NULL AND lesson_revision_id IS NULL AND path_id IS NOT NULL AND path_revision_id IS NOT NULL)),
 FOREIGN KEY(lesson_revision_id,lesson_id) REFERENCES lesson_revision(id,lesson_id),
 FOREIGN KEY(path_revision_id,path_id) REFERENCES path_revision(id,path_id),
 UNIQUE(curriculum_id,lesson_id),
 UNIQUE(curriculum_id,path_id),
 CONSTRAINT curriculum_entry_position UNIQUE(curriculum_id,position) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX curriculum_entry_lesson_revision ON curriculum_entry(lesson_revision_id) WHERE lesson_revision_id IS NOT NULL;
CREATE INDEX curriculum_entry_path_revision ON curriculum_entry(path_revision_id) WHERE path_revision_id IS NOT NULL;

CREATE FUNCTION owns_child(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM child_profile WHERE id=target AND parent_id=app_actor())
$$;
CREATE FUNCTION owns_curriculum(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM curriculum c JOIN child_profile k ON k.id=c.child_id WHERE c.id=target AND k.parent_id=app_actor())
$$;
CREATE FUNCTION guard_child_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM pg_advisory_xact_lock(hashtext('rootnest:children:'||NEW.parent_id));
  IF (SELECT count(*) FROM child_profile WHERE parent_id=NEW.parent_id)>=8 THEN RAISE EXCEPTION 'rootnest:child-limit' USING ERRCODE='23514'; END IF;
 ELSIF NEW.parent_id IS DISTINCT FROM OLD.parent_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'A child profile stays with its parent account' USING ERRCODE='42501';
 END IF;
 NEW.updated_at=CASE WHEN TG_OP='INSERT' THEN now() ELSE greatest(now(),OLD.updated_at) END;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_child_profile BEFORE INSERT OR UPDATE ON child_profile FOR EACH ROW EXECUTE FUNCTION guard_child_profile();
CREATE FUNCTION guard_curriculum() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM 1 FROM child_profile WHERE id=NEW.child_id FOR UPDATE;
  IF (SELECT count(*) FROM curriculum WHERE child_id=NEW.child_id)>=10 THEN RAISE EXCEPTION 'rootnest:plan-limit' USING ERRCODE='23514'; END IF;
 ELSIF NEW.child_id IS DISTINCT FROM OLD.child_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'A plan stays with its child' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_curriculum BEFORE INSERT OR UPDATE ON curriculum FOR EACH ROW EXECUTE FUNCTION guard_curriculum();
-- New entries: published public lessons, published public paths whose lessons are
-- all public, or the parent's own (sealed) paths. Afterwards only the position moves.
CREATE FUNCTION guard_curriculum_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE parent text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-'position') IS DISTINCT FROM (to_jsonb(OLD)-'position') THEN RAISE EXCEPTION 'Only the order of a plan can change' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT k.parent_id INTO parent FROM curriculum c JOIN child_profile k ON k.id=c.child_id WHERE c.id=NEW.curriculum_id FOR UPDATE OF c;
 IF parent IS NULL OR parent IS DISTINCT FROM app_actor() THEN RAISE EXCEPTION 'Plan only for your own children' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM curriculum_entry WHERE curriculum_id=NEW.curriculum_id)>=100 THEN RAISE EXCEPTION 'rootnest:entry-limit' USING ERRCODE='23514'; END IF;
 IF NEW.lesson_revision_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM lesson_revision WHERE id=NEW.lesson_revision_id AND lesson_id=NEW.lesson_id AND status='approved' AND visibility='public') THEN
   RAISE EXCEPTION 'rootnest:unavailable' USING ERRCODE='23514';
  END IF;
 ELSIF NOT EXISTS(SELECT FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=NEW.path_revision_id AND r.path_id=NEW.path_id AND (
   (p.kind='parent' AND p.owner_id=parent AND r.sealed_at IS NOT NULL)
   OR (p.kind='curated' AND r.status='approved' AND r.visibility='public' AND NOT EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public'))))) THEN
  RAISE EXCEPTION 'rootnest:unavailable' USING ERRCODE='23514';
 END IF;
 NEW.added_at=now();
 RETURN NEW;
END $$;
CREATE TRIGGER guard_curriculum_entry BEFORE INSERT OR UPDATE ON curriculum_entry FOR EACH ROW EXECUTE FUNCTION guard_curriculum_entry();

ALTER TABLE child_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE curriculum ENABLE ROW LEVEL SECURITY;
ALTER TABLE curriculum_entry ENABLE ROW LEVEL SECURITY;
CREATE POLICY child_profile_own ON child_profile FOR ALL TO rootnest_content USING(parent_id=app_actor()) WITH CHECK(parent_id=app_actor());
CREATE POLICY curriculum_own ON curriculum FOR ALL TO rootnest_content USING(owns_child(child_id)) WITH CHECK(owns_child(child_id));
CREATE POLICY curriculum_entry_own ON curriculum_entry FOR ALL TO rootnest_content USING(owns_curriculum(curriculum_id)) WITH CHECK(owns_curriculum(curriculum_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON child_profile,curriculum,curriculum_entry TO rootnest_content;

-- Approved lessons stay usable from the parent's saves, own paths and plans, even
-- after retirement from Explore. Withdrawn content never is.
CREATE OR REPLACE FUNCTION saved_lesson_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision r WHERE r.id=target AND r.status='approved' AND
  (EXISTS(SELECT FROM saved_lesson b WHERE b.user_id=app_actor() AND b.revision_id=r.id)
   OR EXISTS(SELECT FROM saved_path b JOIN path_revision p ON p.id=b.revision_id JOIN path_item i ON i.path_revision_id=p.id
     WHERE b.user_id=app_actor() AND p.status='approved' AND i.lesson_revision_id=r.id)
   OR EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id JOIN learning_path lp ON lp.id=p.path_id
     WHERE lp.owner_id=app_actor() AND lp.kind='parent' AND i.lesson_revision_id=r.id)
   OR EXISTS(SELECT FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id JOIN child_profile k ON k.id=c.child_id
     WHERE k.parent_id=app_actor() AND (e.lesson_revision_id=r.id OR EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id
       WHERE i.path_revision_id=e.path_revision_id AND i.lesson_revision_id=r.id AND p.status IN ('approved','draft'))))))
$$;
CREATE OR REPLACE FUNCTION saved_path_access(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND r.status='approved' AND
  (EXISTS(SELECT FROM saved_path b WHERE b.user_id=app_actor() AND b.revision_id=r.id)
   OR EXISTS(SELECT FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id JOIN child_profile k ON k.id=c.child_id WHERE k.parent_id=app_actor() AND e.path_revision_id=r.id)))
$$;

-- Children and plans go first, so their pinned references never block erasure.
-- Revisions someone else's plan still uses are kept, like saved ones.
CREATE OR REPLACE FUNCTION erase_parent_private_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM set_config('rootnest.erasing_user',OLD.id,true);
 DELETE FROM child_profile WHERE parent_id=OLD.id;
 DELETE FROM path_revision r WHERE path_id IN (SELECT id FROM learning_path WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_path b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM curriculum_entry e WHERE e.path_revision_id=r.id);
 DELETE FROM learning_path WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM path_revision WHERE path_id=learning_path.id);
 DELETE FROM lesson_revision r WHERE lesson_id IN (SELECT id FROM lesson WHERE owner_id=OLD.id) AND visibility='private'
 AND NOT EXISTS(SELECT FROM saved_lesson b WHERE b.revision_id=r.id) AND NOT EXISTS(SELECT FROM path_item i WHERE i.lesson_revision_id=r.id)
 AND NOT EXISTS(SELECT FROM curriculum_entry e WHERE e.lesson_revision_id=r.id);
 DELETE FROM lesson WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM lesson_revision WHERE lesson_id=lesson.id);
 DELETE FROM auth_verification WHERE value=OLD.id OR identifier=OLD.email;
 PERFORM set_config('rootnest.erasing_user','',true);RETURN OLD;
END $$;

ALTER TABLE funnel_daily DROP CONSTRAINT funnel_daily_event_check;
ALTER TABLE funnel_daily ADD CONSTRAINT funnel_daily_event_check CHECK(event IN ('explore_view','search','lesson_view','path_view','download','save','sign_up','rating','report','path_create','plan_add'));
