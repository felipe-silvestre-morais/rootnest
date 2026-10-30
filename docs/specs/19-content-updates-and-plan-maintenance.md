# Spec 19: Content updates and plan maintenance

Plans pin exact versions. When something changes, Rootnest offers an explicit update, shows exactly what it would change, and keeps past completion meaningful. Nothing in a plan changes silently.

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
