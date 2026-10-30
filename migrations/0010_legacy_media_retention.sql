-- Archive image pins are private and must never grant public image delivery.
CREATE TABLE legacy_archive_asset (
 revision_id uuid NOT NULL REFERENCES legacy_page_archive(revision_id) ON DELETE CASCADE,
 asset_id uuid NOT NULL REFERENCES media_asset(id) ON DELETE RESTRICT,
 PRIMARY KEY(revision_id,asset_id)
);
CREATE INDEX legacy_archive_media ON legacy_archive_asset(asset_id);
ALTER TABLE legacy_archive_asset ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_media_read ON legacy_archive_asset FOR SELECT TO rootnest_content USING(EXISTS(SELECT FROM legacy_page_archive a WHERE a.revision_id=legacy_archive_asset.revision_id));
CREATE POLICY legacy_media_insert ON legacy_archive_asset FOR INSERT TO rootnest_content WITH CHECK(app_is_admin() AND can_edit_lesson_revision(revision_id) AND can_use_asset(asset_id));
GRANT SELECT,INSERT ON legacy_archive_asset TO rootnest_content;

INSERT INTO legacy_archive_asset(revision_id,asset_id)
 SELECT DISTINCT a.revision_id,m.id FROM legacy_page_archive a
 CROSS JOIN LATERAL jsonb_array_elements(a.pages) p
 CROSS JOIN LATERAL jsonb_array_elements(p->'content'->'blocks') b
 JOIN media_asset m ON m.id::text=b->>'assetId' WHERE b->>'type'='illustration'
 ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION reclaim_abandoned_media() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 DELETE FROM media_asset WHERE (state='pending' AND created_at<now()-interval '1 hour' OR state='ready' AND created_at<now()-interval '7 days')
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM legacy_archive_asset WHERE asset_id=media_asset.id)
$$;
CREATE OR REPLACE FUNCTION erase_parent_unused_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 DELETE FROM media_asset WHERE owner_id=OLD.id
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM legacy_archive_asset WHERE asset_id=media_asset.id);
 RETURN OLD;
END $$;
