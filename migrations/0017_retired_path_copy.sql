-- A curated revision copy may keep a previously shared, now-retired approved
-- lesson. New selections and publication still require public dependencies.
CREATE OR REPLACE FUNCTION can_reuse_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision r WHERE r.id=target AND
  (owns_lesson(r.lesson_id) OR (r.visibility='public' AND r.status='approved') OR
   (app_is_admin() AND r.status='approved' AND EXISTS(SELECT FROM path_item i JOIN path_revision p ON p.id=i.path_revision_id
     WHERE i.lesson_revision_id=r.id AND p.approved_at IS NOT NULL))))
$$;
