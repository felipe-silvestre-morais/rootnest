CREATE TABLE auth_email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  payload text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed','expired')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  error_class text
);
CREATE INDEX auth_email_ready ON auth_email_outbox(available_at) WHERE status IN ('pending','sending');

CREATE FUNCTION can_reuse_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM lesson_revision WHERE id=target AND (owns_lesson(lesson_id) OR (visibility='public' AND status='approved')))
$$;
DROP POLICY path_item_write ON path_item;
CREATE POLICY path_item_write ON path_item FOR ALL TO rootnest_content USING(can_edit_path_revision(path_revision_id)) WITH CHECK(can_edit_path_revision(path_revision_id) AND can_reuse_lesson_revision(lesson_revision_id));
