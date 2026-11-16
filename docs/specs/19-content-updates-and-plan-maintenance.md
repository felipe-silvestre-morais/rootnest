# Spec 19: Content updates and plan maintenance

> Update, 4 November 2026 (migration 0045): **a learning path has one version too**, so nothing below about offering updates applies any more. "Update available", the comparison and "Review newer version" in My Library are removed. When a path changes, plans holding it follow at the end of the edit: a new lesson appears as waiting for a day; a removed lesson leaves the plan if it was neither scheduled nor done; a done one is kept as history (retired) with its completions; a scheduled one stays on its day. Putting a lesson back reuses its assignment.

> Update, 4 November 2026 (migrations 0043 and 0044): **a lesson has one version.** Extra revisions were merged into one (the newest public, else the newest approved, else the newest), with plans, paths, saved lessons, completions, reviews, reports and history pointing to it, and the database now allows only revision 1 per lesson. Admins edit an approved lesson in place in Lesson Studio and families see the change straight away. The same rules as approval still hold: every page has an image and a description, there is at least one learning goal, and the ages still cover every approved path that uses the lesson. Only the lesson's content can change; its status, visibility and approval stay as they are. Each in-place change is logged in `lesson_change` (who, when, which parts) and shown in the editor as "Changes since approval". Parents cannot edit a lesson once it is submitted. To rework a decided lesson, use **Duplicate as a new lesson**, which makes a new draft and leaves the original alone. Plans and saved lessons no longer offer lesson updates. Learning paths still have revisions. The "Update available" offer and comparison below now apply to learning paths only.

Plans pin exact versions. When something changes, Entrello offers an explicit update, shows exactly what it would change, and keeps past completion meaningful. Nothing in a plan changes silently.

## Behaviour

- **Lesson updates.** When a newer published version of a planned lesson exists, the item shows **Update available**. **See what changes** compares the two versions:
  - name, summary, ages, time, difficulty, activity type and number of pages
  - learning goals added and removed
  - whether the parent guide or the answers changed

  The parent then chooses **Use the new version**. This applies to a lesson in a path too, so a withdrawn lesson can be replaced by its newer version.
- **Path updates.** When a newer version of a planned path exists (a curated path, a parent's shared path, or the parent's own path), **See what changes** lists:
  - lessons added and removed
  - lessons whose version changes
  - the new order
  - a changed name or ages

  **Use the new version** then:
  - keeps each existing lesson's assignment and its progress, moving it to the new step number
  - creates assignments for added lessons
  - for removed lessons, keeps a finished assignment as "No longer in this path · done on …" and deletes an unfinished one
  - never moves a lesson back to an older version when the parent already updated it individually
- **Past completion.** A completion records the lesson version it was done with. After an update, a done lesson stays done and reads "Done with an earlier version". Parents can choose **Do it again**.
- **Withdrawn content.** Withdrawn or unavailable lessons and paths are skipped by next lesson, labelled "No longer available", and can be removed or updated when a newer version exists. Their past completions stay in the history, and the files themselves are still refused, as in Spec 13.
- **Retired content.** Retired content (out of Explore but still approved) stays usable, labelled "Retired from Explore".

## Rules (enforced in PostgreSQL)

- An update must be a newer revision of the same lesson or path that the parent may add. That means:
  - a published lesson
  - a published path whose lessons are all published
  - one of the parent's own sealed paths
- Updates go through ownership-checked functions. An entry's title snapshot follows its revision.
- Completions are never rewritten by an update.

## Out of scope

Automatic updates, update notifications by email, and comparing page images.
