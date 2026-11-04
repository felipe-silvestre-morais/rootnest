-- A lesson from page images (4 November 2026): an admin uploads finished pages and the AI pilot writes
-- every lesson field from them. It shares the queue, budget, pause switch and trace with the other kinds.
ALTER TABLE generation_request DROP CONSTRAINT generation_request_kind_check;
ALTER TABLE generation_request ADD CONSTRAINT generation_request_kind_check CHECK(kind IN ('lesson','path','upload'));
