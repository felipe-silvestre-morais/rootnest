-- Learning path covers (an AI drawing or an admin's upload) and the rest of the AI prompts on the AI pilot page.
ALTER TABLE path_revision ADD COLUMN cover_asset_id uuid REFERENCES media_asset(id);
CREATE INDEX path_revision_cover ON path_revision(cover_asset_id) WHERE cover_asset_id IS NOT NULL;

-- A cover is served to anyone who may read its path, without the watermark lesson pages carry.
CREATE FUNCTION path_cover_key(target uuid,variant text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN variant='original' THEN m.original_key ELSE m.preview_key END FROM path_revision r JOIN media_asset m ON m.id=r.cover_asset_id
 WHERE r.id=target AND m.state='ready' AND can_read_path_revision(r.id)
$$;
GRANT EXECUTE ON FUNCTION path_cover_key(uuid,text) TO entrello_content;

-- Covers are kept like lesson pages: cleanup and account erasure leave them alone.
CREATE OR REPLACE FUNCTION reclaim_abandoned_media() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 DELETE FROM media_asset WHERE (state='pending' AND created_at<now()-interval '1 hour' OR state='ready' AND created_at<now()-interval '7 days')
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM legacy_archive_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM path_revision WHERE cover_asset_id=media_asset.id)
$$;
CREATE OR REPLACE FUNCTION erase_parent_unused_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 DELETE FROM media_asset WHERE owner_id=OLD.id
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM legacy_archive_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM path_revision WHERE cover_asset_id=media_asset.id);
 RETURN OLD;
END $$;

ALTER TABLE generation_request DROP CONSTRAINT generation_request_kind_check;
ALTER TABLE generation_request ADD CONSTRAINT generation_request_kind_check CHECK(kind IN ('lesson','path','upload','page_edit','details_refresh','path_cover'));
ALTER TABLE generation_attempt DROP CONSTRAINT generation_attempt_stage_check;
ALTER TABLE generation_attempt ADD CONSTRAINT generation_attempt_stage_check CHECK(stage IN ('input_moderation','plan','plan_moderation','page_image','image_moderation','image_review','lesson_details','details_moderation','path_outline','outline_moderation','page_edit','cover_image'));
CREATE INDEX generation_request_path_cover ON generation_request((input->>'pathRevisionId')) WHERE kind='path_cover';

-- Each prompt an admin can now edit. Null uses Entrello's default; every request keeps the text it used.
ALTER TABLE ai_pilot_control
 ADD COLUMN upload_template text CHECK(char_length(upload_template)<=4000),
 ADD COLUMN cover_template text CHECK(char_length(cover_template)<=4000),
 ADD COLUMN edit_template text CHECK(char_length(edit_template)<=4000),
 ADD COLUMN page_rules text CHECK(char_length(page_rules)<=4000),
 ADD COLUMN writing_rules text CHECK(char_length(writing_rules)<=4000),
 ADD COLUMN narration_rules text CHECK(char_length(narration_rules)<=4000),
 ADD COLUMN path_rules text CHECK(char_length(path_rules)<=4000);
