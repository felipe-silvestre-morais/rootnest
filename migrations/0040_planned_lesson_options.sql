-- Each planned lesson carries the lesson studio's choices, so it can be generated straight from the path page.
ALTER TABLE path_planned_lesson
  ADD COLUMN activity_style text NOT NULL DEFAULT 'explain-practise' CHECK(activity_style IN ('explain','explain-practise','hands-on','puzzle','colouring','quiz')),
  ADD COLUMN difficulty text NOT NULL DEFAULT 'introductory' CHECK(difficulty IN ('introductory','developing','challenging')),
  ADD COLUMN paper_size text NOT NULL DEFAULT 'A4' CHECK(paper_size IN ('A4','A3','A2','A1')),
  ADD COLUMN orientation text NOT NULL DEFAULT 'portrait' CHECK(orientation IN ('portrait','landscape'));
