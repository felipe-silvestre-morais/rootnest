-- Signed-in families can give a blog post a heart; everyone sees how many it has.
CREATE TABLE blog_post_heart (
  post_id uuid NOT NULL REFERENCES blog_post(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id,user_id)
);
CREATE INDEX blog_post_heart_user ON blog_post_heart(user_id);
ALTER TABLE blog_post_heart ENABLE ROW LEVEL SECURITY;
-- People see and change only their own hearts, and only on posts they can read.
CREATE POLICY blog_heart_own ON blog_post_heart FOR SELECT TO rootnest_content USING(user_id=app_actor());
CREATE POLICY blog_heart_add ON blog_post_heart FOR INSERT TO rootnest_content
  WITH CHECK(user_id=app_actor() AND EXISTS(SELECT 1 FROM blog_post b WHERE b.id=post_id AND b.status='published'));
CREATE POLICY blog_heart_remove ON blog_post_heart FOR DELETE TO rootnest_content USING(user_id=app_actor());
GRANT SELECT,INSERT,DELETE ON blog_post_heart TO rootnest_content;

-- How many hearts a post has, for posts the caller can read. Who gave them stays private.
CREATE FUNCTION blog_heart_count(post uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT count(*)::int FROM blog_post_heart h JOIN blog_post b ON b.id=h.post_id
  WHERE h.post_id=post AND (b.status='published' OR app_can_review())
$$;
REVOKE ALL ON FUNCTION blog_heart_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION blog_heart_count(uuid) TO rootnest_content;
