-- A protected copy of page 1 for viewers without Premium (19 November 2026): the top third is readable and the rest
-- is blurred behind a Go Premium band. It is stored beside the clear preview, so neither replaces the other.
ALTER TABLE lesson_render DROP CONSTRAINT lesson_render_kind_check;
ALTER TABLE lesson_render ADD CONSTRAINT lesson_render_kind_check CHECK(kind IN ('pdf','guide','page-1','page-2','preview-1','preview-2','card-1','locked-1'));
