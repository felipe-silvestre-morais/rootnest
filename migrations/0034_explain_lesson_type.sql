-- A lesson that only explains an idea, with no activity for the child to complete.
ALTER TABLE lesson_revision DROP CONSTRAINT lesson_revision_activity_type_check;
ALTER TABLE lesson_revision ADD CONSTRAINT lesson_revision_activity_type_check CHECK(activity_type IN ('explain','explain-practise','hands-on','puzzle','colouring','quiz'));
