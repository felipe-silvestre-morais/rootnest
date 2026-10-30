ALTER TABLE media_asset DROP CONSTRAINT media_asset_role_check;
ALTER TABLE media_asset ADD CONSTRAINT media_asset_role_check CHECK(role IN ('printable_image','illustration'));
ALTER TABLE media_asset ALTER COLUMN role SET DEFAULT 'printable_image';
ALTER TABLE lesson_page ADD COLUMN asset_id uuid REFERENCES media_asset(id) ON DELETE RESTRICT;
ALTER TABLE lesson_page ADD COLUMN alt_text text NOT NULL DEFAULT '' CHECK(length(alt_text)<=300);
ALTER TABLE lesson_page DROP CONSTRAINT lesson_page_content_check;
ALTER TABLE lesson_page DROP CONSTRAINT lesson_page_structured_blocks;
ALTER TABLE lesson_page ADD CONSTRAINT lesson_page_representation CHECK(
  (asset_id IS NOT NULL AND content='{}'::jsonb AND length(btrim(alt_text))>0)
  OR (asset_id IS NULL AND content ? 'blocks' AND coalesce(jsonb_typeof(content->'blocks')='array',false))
);
ALTER TABLE lesson_page ADD CONSTRAINT lesson_page_pinned_media FOREIGN KEY(revision_id,asset_id)
  REFERENCES revision_asset(revision_id,asset_id) DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION guard_image_page() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE media_width integer; media_height integer;
BEGIN
 IF NEW.asset_id IS NOT NULL THEN
   SELECT width,height INTO media_width,media_height FROM media_asset WHERE id=NEW.asset_id AND state='ready' AND role IN ('printable_image','illustration') FOR SHARE;
   IF NOT FOUND OR NOT can_use_asset(NEW.asset_id) THEN RAISE EXCEPTION 'Choose a ready page image' USING ERRCODE='23514'; END IF;
   NEW.orientation=CASE WHEN media_width>media_height THEN 'landscape' ELSE 'portrait' END;
   NEW.page_type='image';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER image_page_media BEFORE INSERT OR UPDATE ON lesson_page FOR EACH ROW EXECUTE FUNCTION guard_image_page();

-- Earlier block layouts are historical data, never new editable page definitions.
CREATE TABLE legacy_page_archive (
 revision_id uuid PRIMARY KEY REFERENCES lesson_revision(id) ON DELETE CASCADE,
 pages jsonb NOT NULL CHECK(jsonb_typeof(pages)='array'),
 archived_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE legacy_page_archive ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_archive_read ON legacy_page_archive FOR SELECT TO rootnest_content USING(app_can_review() OR EXISTS(SELECT FROM lesson_revision r WHERE r.id=revision_id AND owns_lesson(r.lesson_id)));
CREATE POLICY legacy_archive_insert ON legacy_page_archive FOR INSERT TO rootnest_content WITH CHECK(app_is_admin() AND can_edit_lesson_revision(revision_id));
GRANT SELECT,INSERT ON legacy_page_archive TO rootnest_content;
