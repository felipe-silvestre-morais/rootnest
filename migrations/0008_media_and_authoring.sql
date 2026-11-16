ALTER TABLE lesson_revision ADD COLUMN prerequisites jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(prerequisites)='array');
ALTER TABLE lesson_revision ADD COLUMN edit_version integer NOT NULL DEFAULT 0 CHECK(edit_version>=0);

CREATE TABLE media_asset (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  role asset_role NOT NULL DEFAULT 'illustration' CHECK(role='illustration'),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready')),
  original_key text NOT NULL UNIQUE CHECK(original_key ~ '^media/[0-9a-f-]+/original.webp$'),
  preview_key text NOT NULL UNIQUE CHECK(preview_key ~ '^media/[0-9a-f-]+/preview.webp$'),
  filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 160),
  mime_type text NOT NULL DEFAULT 'image/webp' CHECK(mime_type='image/webp'),
  byte_size integer CHECK(byte_size BETWEEN 1 AND 8388608),
  width integer CHECK(width>0), height integer CHECK(height>0),
  sha256 text CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  origin text NOT NULL CHECK(origin IN ('human','ai','licensed')),
  rights text NOT NULL CHECK(length(btrim(rights)) BETWEEN 1 AND 1000),
  licence text NOT NULL CHECK(length(btrim(licence)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(state<>'ready' OR (byte_size IS NOT NULL AND width IS NOT NULL AND height IS NOT NULL AND sha256 IS NOT NULL AND width::bigint*height<=20000000))
);
CREATE INDEX media_owner ON media_asset(owner_id);
CREATE TABLE revision_asset (
  revision_id uuid NOT NULL REFERENCES lesson_revision(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES media_asset(id) ON DELETE RESTRICT,
  PRIMARY KEY(revision_id,asset_id)
);
CREATE INDEX revision_asset_asset ON revision_asset(asset_id);
CREATE TABLE media_deletion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION asset_is_public(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM revision_asset a JOIN lesson_revision r ON r.id=a.revision_id
   WHERE a.asset_id=target AND r.status='approved' AND r.visibility='public')
$$;
CREATE FUNCTION can_use_asset(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM media_asset WHERE id=target AND state='ready' AND (owner_id=app_actor() OR app_can_review() OR asset_is_public(id)))
$$;
CREATE FUNCTION guard_media_asset() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
   IF OLD.state='ready' AND (to_jsonb(NEW)-'owner_id') IS DISTINCT FROM (to_jsonb(OLD)-'owner_id') THEN
     RAISE EXCEPTION 'Ready media is immutable' USING ERRCODE='23514';
   END IF;
   IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND NOT (NEW.owner_id IS NULL AND pg_trigger_depth()>1) THEN
     RAISE EXCEPTION 'Media ownership is immutable' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER media_immutable BEFORE UPDATE ON media_asset FOR EACH ROW EXECUTE FUNCTION guard_media_asset();
CREATE FUNCTION guard_asset_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; frozen timestamptz;
BEGIN
 target=CASE WHEN TG_OP='DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
 SELECT approved_at INTO frozen FROM lesson_revision WHERE id=target FOR UPDATE;
 IF frozen IS NOT NULL THEN RAISE EXCEPTION 'Approved media references are immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP<>'DELETE' THEN
   IF TG_OP='UPDATE' AND (NEW.revision_id<>OLD.revision_id OR NEW.asset_id<>OLD.asset_id) THEN RAISE EXCEPTION 'Replace draft references explicitly' USING ERRCODE='23514'; END IF;
   PERFORM id FROM media_asset WHERE id=NEW.asset_id AND state='ready' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Illustration must be ready' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER asset_reference_guard BEFORE INSERT OR UPDATE OR DELETE ON revision_asset FOR EACH ROW EXECUTE FUNCTION guard_asset_reference();
CREATE FUNCTION queue_media_deletion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 INSERT INTO media_deletion(object_key) VALUES(OLD.original_key),(OLD.preview_key) ON CONFLICT DO NOTHING;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION queue_media_deletion() FROM PUBLIC;
CREATE TRIGGER queue_deleted_media AFTER DELETE ON media_asset FOR EACH ROW EXECUTE FUNCTION queue_media_deletion();
CREATE FUNCTION erase_parent_unused_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 DELETE FROM media_asset WHERE owner_id=OLD.id AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id);
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION erase_parent_unused_media() FROM PUBLIC;
-- PostgreSQL runs same-event triggers alphabetically: content cleanup precedes this.
CREATE TRIGGER zz_erase_private_media BEFORE DELETE ON auth_user FOR EACH ROW EXECUTE FUNCTION erase_parent_unused_media();
CREATE FUNCTION reclaim_abandoned_media() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 DELETE FROM media_asset WHERE (state='pending' AND created_at<now()-interval '1 hour' OR state='ready' AND created_at<now()-interval '7 days')
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
$$;
REVOKE ALL ON FUNCTION reclaim_abandoned_media() FROM PUBLIC;

ALTER TABLE media_asset ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_read ON media_asset FOR SELECT TO entrello_content USING(owner_id=app_actor() OR app_can_review() OR (state='ready' AND asset_is_public(id)));
CREATE POLICY media_insert ON media_asset FOR INSERT TO entrello_content WITH CHECK(app_is_admin() AND owner_id=app_actor());
CREATE POLICY media_update ON media_asset FOR UPDATE TO entrello_content USING(app_is_admin()) WITH CHECK(app_is_admin());
CREATE POLICY media_delete ON media_asset FOR DELETE TO entrello_content USING(app_is_admin() OR owner_id=app_actor());
ALTER TABLE revision_asset ENABLE ROW LEVEL SECURITY;
CREATE POLICY asset_ref_read ON revision_asset FOR SELECT TO entrello_content USING(can_read_lesson_revision(revision_id));
CREATE POLICY asset_ref_write ON revision_asset FOR ALL TO entrello_content USING(can_edit_lesson_revision(revision_id)) WITH CHECK(can_edit_lesson_revision(revision_id) AND can_use_asset(asset_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON media_asset,revision_asset TO entrello_content;
