-- A smaller copy of page 1 for lesson cards (6 November 2026): the full preview was about 150 KB and cards show it
-- about 300 pixels wide. It is stored like the other renders of a revision.
ALTER TABLE lesson_render DROP CONSTRAINT lesson_render_kind_check;
ALTER TABLE lesson_render ADD CONSTRAINT lesson_render_kind_check CHECK(kind IN ('pdf','guide','page-1','page-2','preview-1','preview-2','card-1'));
