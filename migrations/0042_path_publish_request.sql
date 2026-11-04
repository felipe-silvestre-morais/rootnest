-- Publish on a path whose lessons still need review sends them to review together; the path waits here
-- and publishes itself, as the admin who asked, once every lesson is approved. problem holds why it could not.
CREATE TABLE path_publish_request (
  path_id uuid PRIMARY KEY REFERENCES learning_path(id) ON DELETE CASCADE,
  requested_by text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  problem text NOT NULL DEFAULT '' CHECK(char_length(problem)<=2000)
);
ALTER TABLE path_publish_request ENABLE ROW LEVEL SECURITY;
-- Reviewers see waiting paths so an approval can finish them; only admins ask, change or stop.
CREATE POLICY path_publish_request_read ON path_publish_request FOR SELECT TO rootnest_content USING(app_can_review());
CREATE POLICY path_publish_request_write ON path_publish_request FOR ALL TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
GRANT SELECT,INSERT,UPDATE,DELETE ON path_publish_request TO rootnest_content;
