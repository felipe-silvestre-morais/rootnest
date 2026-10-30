-- Better Auth invokes signup email hooks inside its user transaction. The outbox
-- connection is separate, so an immediate FK cannot see that uncommitted user.
-- Workers check identity existence; a trigger erases queued mail on account deletion.
ALTER TABLE auth_email_outbox DROP CONSTRAINT auth_email_outbox_user_id_fkey;
CREATE INDEX auth_email_user ON auth_email_outbox(user_id);
CREATE FUNCTION erase_parent_queued_email() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  DELETE FROM auth_email_outbox WHERE user_id=OLD.id;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION erase_parent_queued_email() FROM PUBLIC;
CREATE TRIGGER erase_queued_email BEFORE DELETE ON auth_user FOR EACH ROW EXECUTE FUNCTION erase_parent_queued_email();
