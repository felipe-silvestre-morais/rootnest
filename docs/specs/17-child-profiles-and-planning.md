# Spec 17 — Private child profiles and simple planning

Parents can optionally add children and keep a simple plan of lessons and learning paths for each one. Browsing, downloading, saving and making paths never require a child profile.

## Child data: minimal by design

- **A child profile holds only:**
  - a nickname (1–40 characters, a nickname is fine)
  - a learning age from 3 to 13, maintained by the parent and used to suggest suitable lessons
  - a card colour
- **Never collected:** surnames, photos, birth dates, schools, child accounts, free-text notes, assessments, or any health or special-category data.
- **Limits:** up to 8 children per account.
- **Before the first child is added,** the parent sees what is stored, who can see it, and how to delete it, and confirms it.
- **Who can see it:** profiles belong to one parent account. Shared guardianship is deferred. Row-level security restricts profiles to that account. Moderators and administrators cannot read them.
- **Where child data never goes:** server logs, funnel totals (which count only "added to a plan", with no child, account or resource), AI prompts and public pages. Nicknames never appear in URLs: a child is addressed as `/plan/<id>`, an opaque id. The empty-plan link to Explore uses the ordinary public age filter (`?age=6`), which identifies no one.
- **Deletion:**
  - Deleting a child immediately deletes that child's plans and entries, after a confirmation that says exactly this.
  - Deleting the account deletes every child profile and plan.
  - Account export includes the children, their plans and every entry.
- **Production switch:** collection is off in production unless `CHILD_PROFILES_ENABLED=true`, which should only be set once the privacy notice covers child profiles (purpose, legal basis, retention and rights). `npm run beta:check` reports the setting.

## Plans

- **Plans per child:** each child has plans, with exactly one active plan. The first plan, "<nickname>'s plan", is created with the child. A parent may start another plan, rename one, or make another plan active. Earlier plans keep their entries.
- **Entries:** a plan's ordered entries each refer to exactly one lesson revision or one learning-path revision. This is enforced with checked composite foreign keys and an exactly-one check. A lesson or path appears at most once in a plan.
- **What can be added:**
  - published public lessons
  - published public paths
  - the parent's own paths (Spec 16), pinned to their latest saved revision
- **Pinned versions:** entries pin the exact revision. Later edits or curator updates never change a plan; explicit upgrades are Spec 19.
- **Retired and withdrawn content:** retired content stays usable from the plan. Withdrawn content shows as unavailable.
- **Path entries:** a path stays visible as one grouped entry listing its lessons in order.
- **Adding:** use **Add to my child's plan** on lesson and path pages and on My paths. With several children, the parent picks one. A lesson already in the plan shows "Already in Mia's plan". With no children, the parent gets a link to add one first.
- **My Plan (`/plan`):** shows one tab per child and the active plan's entries. Each entry has Open, Move up / Move down and Remove, and removal offers **Undo**. There are empty states for signed-out parents, parents with no children and empty plans.
- **What this spec does not track:** saving, planning and completing are separate. This spec records no completion or progress; that is Spec 18.
- **Limits:** 100 entries per plan, 10 plans per child, and rate limits on plan changes.

## Verification

Integration tests cover:

- isolation between parents and from reviewers
- the exactly-one and duplicate checks
- refusal of drafts, withdrawn content and other parents' paths
- revision pinning after the source path is edited
- path deletion being blocked while the path is in a plan
- deleting a child and deleting the account
- export

End-to-end tests cover adding a child, adapting a path, reordering, adding to a plan, undoing a removal, and axe and phone-width checks.
