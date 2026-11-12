-- How a planned lesson's pages look, chosen on the path page: the image style, how much text and how many sections.
ALTER TABLE path_planned_lesson
  ADD COLUMN image_style text NOT NULL DEFAULT 'cartoon' CHECK(image_style IN ('storybook','cartoon','vivid','comic','explorer')),
  ADD COLUMN text_amount text NOT NULL DEFAULT 'some' CHECK(text_amount IN ('few','some','more')),
  ADD COLUMN sections text NOT NULL DEFAULT 'auto' CHECK(sections IN ('auto','one','few','many','most'));
