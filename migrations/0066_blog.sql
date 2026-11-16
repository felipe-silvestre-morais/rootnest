-- The Entrello blog (15 November 2026): moderators and administrators write posts for families, such as new lessons
-- and new features. A post has a title, a short summary, a cover picture, a body in simple formatting (headings,
-- lists, quotes, bold, italic, links and pictures) and, optionally, lessons and learning paths shown as cards.
-- Drafts are seen only by staff; everyone reads published posts. Addresses are /blog/<title>-<id>, as for lessons.
CREATE TABLE blog_post (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 140),
  summary text NOT NULL DEFAULT '' CHECK(length(summary)<=300),
  body text NOT NULL DEFAULT '' CHECK(length(body)<=40000),
  category text NOT NULL DEFAULT 'news' CHECK(category IN ('news','new-lessons','new-features','tips')),
  cover_asset_id uuid REFERENCES media_asset(id),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')),
  published_at timestamptz,
  author_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  edit_version integer NOT NULL DEFAULT 0,
  CHECK(status='draft' OR published_at IS NOT NULL)
);
CREATE INDEX blog_post_published ON blog_post(published_at DESC) WHERE status='published';
CREATE INDEX blog_post_cover ON blog_post(cover_asset_id) WHERE cover_asset_id IS NOT NULL;

-- Every picture a post uses (its cover and the pictures in its body), so cleanup and account erasure keep them.
CREATE TABLE blog_post_asset (
  post_id uuid NOT NULL REFERENCES blog_post(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES media_asset(id),
  PRIMARY KEY(post_id,asset_id)
);
CREATE INDEX blog_post_asset_asset ON blog_post_asset(asset_id);

-- Lessons and learning paths a post shows as cards, in order. A card whose lesson or path is no longer public is
-- simply not shown.
CREATE TABLE blog_post_item (
  post_id uuid NOT NULL REFERENCES blog_post(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK(position BETWEEN 0 AND 11),
  lesson_id uuid REFERENCES lesson(id) ON DELETE CASCADE,
  path_id uuid REFERENCES learning_path(id) ON DELETE CASCADE,
  PRIMARY KEY(post_id,position),
  CHECK(num_nonnulls(lesson_id,path_id)=1)
);
CREATE UNIQUE INDEX blog_post_item_lesson ON blog_post_item(post_id,lesson_id) WHERE lesson_id IS NOT NULL;
CREATE UNIQUE INDEX blog_post_item_path ON blog_post_item(post_id,path_id) WHERE path_id IS NOT NULL;

ALTER TABLE blog_post ENABLE ROW LEVEL SECURITY;
ALTER TABLE blog_post_asset ENABLE ROW LEVEL SECURITY;
ALTER TABLE blog_post_item ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION can_read_blog_post(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM blog_post WHERE id=target AND (status='published' OR app_can_review()))
$$;
GRANT EXECUTE ON FUNCTION can_read_blog_post(uuid) TO entrello_content;
CREATE POLICY blog_read ON blog_post FOR SELECT TO entrello_content USING(status='published' OR (SELECT app_can_review()));
CREATE POLICY blog_add ON blog_post FOR INSERT TO entrello_content WITH CHECK((SELECT app_can_review()) AND author_id=app_actor());
CREATE POLICY blog_change ON blog_post FOR UPDATE TO entrello_content USING((SELECT app_can_review())) WITH CHECK((SELECT app_can_review()));
CREATE POLICY blog_remove ON blog_post FOR DELETE TO entrello_content USING((SELECT app_can_review()));
CREATE POLICY blog_asset_read ON blog_post_asset FOR SELECT TO entrello_content USING(can_read_blog_post(post_id));
CREATE POLICY blog_asset_add ON blog_post_asset FOR INSERT TO entrello_content WITH CHECK((SELECT app_can_review()));
CREATE POLICY blog_asset_remove ON blog_post_asset FOR DELETE TO entrello_content USING((SELECT app_can_review()));
CREATE POLICY blog_item_read ON blog_post_item FOR SELECT TO entrello_content USING(can_read_blog_post(post_id));
CREATE POLICY blog_item_add ON blog_post_item FOR INSERT TO entrello_content WITH CHECK((SELECT app_can_review()));
CREATE POLICY blog_item_remove ON blog_post_item FOR DELETE TO entrello_content USING((SELECT app_can_review()));
GRANT SELECT,INSERT,UPDATE,DELETE ON blog_post TO entrello_content;
GRANT SELECT,INSERT,DELETE ON blog_post_asset,blog_post_item TO entrello_content;

-- The author and timestamps come from the database, never from a form.
CREATE FUNCTION guard_blog_post() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    NEW.id:=OLD.id;NEW.author_id:=OLD.author_id;NEW.created_at:=OLD.created_at;
    NEW.updated_at:=now();NEW.updated_by:=nullif(app_actor(),'');
    -- The first publication date stays when a post is unpublished and published again.
    IF NEW.status='published' THEN NEW.published_at:=coalesce(OLD.published_at,NEW.published_at,now()); END IF;
  ELSE
    NEW.created_at:=now();NEW.updated_at:=now();NEW.updated_by:=nullif(app_actor(),'');
    IF NEW.status='published' THEN NEW.published_at:=coalesce(NEW.published_at,now()); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER blog_post_guard BEFORE INSERT OR UPDATE ON blog_post FOR EACH ROW EXECUTE FUNCTION guard_blog_post();

-- A picture's storage key, for anyone who may read the post that uses it. Public posts show the unwatermarked
-- picture, as path covers do: these are Entrello's own pictures, chosen for the blog.
CREATE FUNCTION blog_image_key(post uuid,asset uuid,variant text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT CASE WHEN variant='original' THEN m.original_key ELSE m.preview_key END
  FROM blog_post_asset a JOIN media_asset m ON m.id=a.asset_id
  WHERE a.post_id=post AND a.asset_id=asset AND m.state='ready' AND can_read_blog_post(post)
$$;
GRANT EXECUTE ON FUNCTION blog_image_key(uuid,uuid,text) TO entrello_content;

-- Pictures used by a blog post are kept like lesson pages and path covers: cleanup and account erasure leave them alone.
CREATE OR REPLACE FUNCTION reclaim_abandoned_media() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 DELETE FROM media_asset WHERE (state='pending' AND created_at<now()-interval '1 hour' OR state='ready' AND created_at<now()-interval '7 days')
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM legacy_archive_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM path_revision WHERE cover_asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM blog_post_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM blog_post WHERE cover_asset_id=media_asset.id)
$$;
CREATE OR REPLACE FUNCTION erase_parent_unused_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 DELETE FROM media_asset WHERE owner_id=OLD.id
 AND NOT EXISTS(SELECT FROM revision_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM legacy_archive_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM path_revision WHERE cover_asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM blog_post_asset WHERE asset_id=media_asset.id)
 AND NOT EXISTS(SELECT FROM blog_post WHERE cover_asset_id=media_asset.id);
 RETURN OLD;
END $$;
