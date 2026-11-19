-- Premium access (18 November 2026). Lessons and paths are free or premium, chosen by an admin; lessons made by
-- parents and parents' own paths are always free. A parent is premium while they hold an active subscription;
-- moderators and admins see everything. Payment is mocked for now: subscribe_premium() always succeeds, and
-- real billing later writes the same rows (provider, provider_ref) and logs its events in subscription_event.
ALTER TABLE lesson ADD COLUMN premium boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT lesson_parent_lessons_free CHECK(NOT (contributed AND premium));
ALTER TABLE learning_path ADD COLUMN premium boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT learning_path_parent_paths_free CHECK(NOT (kind='parent' AND premium));

-- Only admins choose free or premium. Migrations and maintenance (no actor) may set it too.
CREATE FUNCTION guard_premium_flag() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF app_actor() IS NOT NULL AND NOT app_is_admin()
     AND (TG_OP='INSERT' AND NEW.premium OR TG_OP='UPDATE' AND NEW.premium IS DISTINCT FROM OLD.premium) THEN
    RAISE EXCEPTION 'Only admins choose whether this is premium.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lesson_premium_guard BEFORE INSERT OR UPDATE OF premium ON lesson FOR EACH ROW EXECUTE FUNCTION guard_premium_flag();
CREATE TRIGGER learning_path_premium_guard BEFORE INSERT OR UPDATE OF premium ON learning_path FOR EACH ROW EXECUTE FUNCTION guard_premium_flag();

CREATE TABLE subscription(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK(plan='premium'),
  billing_interval text NOT NULL CHECK(billing_interval IN ('month','year')),
  status text NOT NULL CHECK(status IN ('active','canceled')),
  provider text NOT NULL DEFAULT 'mock' CHECK(provider IN ('mock','stripe')),
  provider_ref text CHECK(char_length(provider_ref)<=200),
  started_at timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL,
  canceled_at timestamptz,
  CHECK((status='canceled')=(canceled_at IS NOT NULL))
);
CREATE UNIQUE INDEX subscription_one_active ON subscription(user_id) WHERE status='active';
CREATE INDEX subscription_user ON subscription(user_id,started_at DESC);
CREATE TABLE subscription_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES subscription(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('subscribed','canceled')),
  at timestamptz NOT NULL DEFAULT now(),
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX subscription_event_user ON subscription_event(user_id,at DESC);
ALTER TABLE subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscription_own ON subscription FOR SELECT TO entrello_content USING(user_id=app_actor());
CREATE POLICY subscription_event_own ON subscription_event FOR SELECT TO entrello_content USING(user_id=app_actor());
GRANT SELECT ON subscription,subscription_event TO entrello_content;

CREATE FUNCTION app_has_premium() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT app_can_review() OR EXISTS(SELECT FROM subscription WHERE user_id=app_actor() AND status='active')
$$;
-- Whether the actor may use a lesson revision's locked parts (pages 2+, PDFs, answers, plan, own paths).
CREATE FUNCTION lesson_open(revision uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=revision
    AND (NOT l.premium OR l.owner_id=app_actor() OR app_has_premium()))
$$;
CREATE FUNCTION path_open(revision uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM path_revision r JOIN learning_path p ON p.id=r.path_id WHERE r.id=revision
    AND (NOT p.premium OR p.owner_id=app_actor() OR app_has_premium()))
$$;

-- Mock checkout: always succeeds. A second call while active returns the same subscription (double clicks, two tabs).
CREATE FUNCTION subscribe_premium(chosen text) RETURNS SETOF subscription LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor text:=app_actor(); made subscription;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Sign in to subscribe.' USING ERRCODE='42501'; END IF;
  IF chosen NOT IN ('month','year') THEN RAISE EXCEPTION 'Choose monthly or yearly.' USING ERRCODE='22023'; END IF;
  INSERT INTO subscription(user_id,plan,billing_interval,status,current_period_end)
    VALUES(actor,'premium',chosen,'active',now()+CASE chosen WHEN 'year' THEN interval '1 year' ELSE interval '1 month' END)
    ON CONFLICT (user_id) WHERE status='active' DO NOTHING RETURNING * INTO made;
  IF made.id IS NOT NULL THEN
    INSERT INTO subscription_event(subscription_id,user_id,kind,detail)
      VALUES(made.id,actor,'subscribed',jsonb_build_object('interval',chosen,'price',CASE chosen WHEN 'year' THEN 59 ELSE 6.99 END,'currency','EUR','provider','mock'));
  END IF;
  RETURN QUERY SELECT * FROM subscription WHERE user_id=actor AND status='active';
END $$;
CREATE FUNCTION cancel_premium() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor text:=app_actor(); ended uuid;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Sign in first.' USING ERRCODE='42501'; END IF;
  UPDATE subscription SET status='canceled',canceled_at=now() WHERE user_id=actor AND status='active' RETURNING id INTO ended;
  IF ended IS NULL THEN RETURN false; END IF;
  INSERT INTO subscription_event(subscription_id,user_id,kind,detail) VALUES(ended,actor,'canceled','{"provider":"mock"}');
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app_has_premium(),lesson_open(uuid),path_open(uuid),subscribe_premium(text),cancel_premium() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_has_premium(),lesson_open(uuid),path_open(uuid),subscribe_premium(text),cancel_premium() TO entrello_content;

-- Owner decision (18 November 2026): lessons at position 3 or later of any curated path become premium, once.
-- Parent-made paths are ignored, and so are lessons made by parents. Paths themselves stay free.
UPDATE lesson l SET premium=true
WHERE NOT l.contributed AND l.id IN (
  SELECT pi.lesson_id FROM path_item pi
  JOIN (SELECT DISTINCT ON (pr.path_id) pr.id FROM path_revision pr JOIN learning_path p ON p.id=pr.path_id
        WHERE p.kind='curated' ORDER BY pr.path_id,pr.revision_number DESC) cur ON cur.id=pi.path_revision_id
  WHERE pi.position>=3);
