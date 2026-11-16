-- A row being inserted with RETURNING is not yet visible to lookup functions, so
-- the read policy checks the row's own owner and kind as well (fixes 0021).
DROP POLICY path_read ON learning_path;
CREATE POLICY path_read ON learning_path FOR SELECT TO entrello_content USING(owner_id=app_actor() OR (app_can_review() AND kind='curated') OR can_read_path(id));
