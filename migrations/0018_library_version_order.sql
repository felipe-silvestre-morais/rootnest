-- A withdrawn saved row is intentionally hidden by content RLS. Its saved
-- revision number remains visible only to the account that bookmarked it.
CREATE FUNCTION saved_revision_number(target uuid,resource_kind text) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN resource_kind='lesson' THEN
  (SELECT r.revision_number FROM saved_lesson b JOIN lesson_revision r ON r.id=b.revision_id WHERE b.user_id=app_actor() AND r.id=target LIMIT 1)
 ELSE
  (SELECT r.revision_number FROM saved_path b JOIN path_revision r ON r.id=b.revision_id WHERE b.user_id=app_actor() AND r.id=target LIMIT 1)
 END
$$;
REVOKE ALL ON FUNCTION saved_revision_number(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION saved_revision_number(uuid,text) TO entrello_content;
