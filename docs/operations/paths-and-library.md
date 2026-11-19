# Curated paths and personal library

Specs 12–13 extend the published catalogue. Existing complete image pages, watermarked downloads, ages 3–13, PostgreSQL and deferred production hosting remain fixed. These features do not collect child data or create progress records.

## Local setup and roles

Run `npm run db:up`, `npm run db:setup`, then build/start the app as described in README. Migrations 0016–0018 extend existing path records and add bookmarks, path decisions and version helpers. No applied migrations were rewritten. Existing development paths stay private until an editor adds a goal, verifies their selected lesson versions and publishes them.

Admins open **Path workshop** from their account or `/admin/paths`. Parents cannot author Entrello paths; moderators can review and decide publication, while admins create/edit/duplicate. Parents make their own paths from scratch: they cannot adapt or copy a published path (removed 18 November 2026), and paths adapted before then keep their "Adapted from" note. Admins choose whether each path is Free or Premium; parents' paths are always free.

The workshop (migration 0046, 2026-11-04) lists curated paths as cards, 24 per page: state tabs with counts (Drafts, Waiting for lessons, Publishing stopped, Published, Not public, Withdrawn), a search box (title, summary, goal, tags or subject; part words; small typos), and filters for subject, age, length and lessons still to make or no longer published. Each card shows the first lesson pages, ages, lessons and minutes, how many families use it, whether AI planned it and what it still needs. The search and filters live in the address, so Back works and a view can be shared. With 10,000 paths a search takes about 10–90 ms. Since migration 0047 administrators also see every parent path here, private ones included ("Made by" filter; cards say "By a parent"), and can edit them in place; only the parent can share one, and an admin can stop sharing it. Moderators see Entrello's paths only. Admin grants still require the operator command `npm run account:role -- YOUR_EMAIL admin`; no default credentials or public promotion endpoint exists.

## Make a curated path

Create a path with title, primary subject, description, learning goal, ages and optional prerequisites. Add published lessons, including cross-subject lessons. Each logical lesson appears once and every selected lesson must fit the path's full age range. Use Move up/down to establish the teaching order. Save a private draft before reviewing publication. Save conflicts preserve the form; reload only after copying any changes you need. Tab-local recovery can restore unsaved path metadata and selections when returning to a draft; sign-out/deletion clears it.

Confirm the sequence, age fit and learning goal, then **Publish path**. The database locks dependencies, validates ordered positions/ages/publication and freezes the exact revision. Self-review is permitted for the single-editor pilot and explained in the panel, consistent with Spec 10. Decisions are recorded in append-only history. Retiring or withdrawing requires a reason; reinstatement also requires an admin. Since migration 0045 (2026-11-04) each path has one version. An admin edits a published path in place: **Save changes** asks for confirmation, then families see the change at once. The database refuses an edit that would break the path (no lessons, an unpublished lesson, ages that do not fit, no goal or tags), and the editor shows why. Each live edit is listed under **Changes since publishing** with who made it and which parts changed. **Add N new lessons** joins planned lessons to a published path once they are published. **Duplicate as a new path** makes a separate private draft; a withdrawn path is reworked that way. A duplicate can keep a retired lesson, but must replace it before publishing.

Plans follow a live edit: new lessons appear as waiting for a day, and a removed lesson leaves the plan unless it is scheduled or done. A done lesson stays in the plan's history; a scheduled one stays on its day.

Parents browse `/paths`, with visible wrapping age/subject choices and a link from Explore. Path details list the goal, prerequisites, total time and ordered lessons. `/lesson-revisions/:id` opens the lesson in the path. Public paths disappear if any dependency is unpublished or withdrawn. No merged path PDF is generated; existing individual watermarked lesson downloads are reused.

## Save and find resources

Verified accounts use **Save lesson** or **Save path** on cards/details. My Library (`/library`) offers Everything/Lessons/Learning paths filters and title search. Each bookmark pins its saved revision, stores its original public title and belongs only to the saving account. Concurrent repeat saves produce one bookmark. Saving a path does not create independent lesson bookmarks or a child plan, but grants access to that path's exact approved lesson versions.

The library marks retired resources and unavailable resources. Retirement removes public discovery while preserving already-saved approved content; withdrawal blocks serving. Lessons and paths each have one version, so a saved lesson or path never offers an update: it shows the current content.

Removal revokes the bookmark's private grants immediately. A saved path may still grant an independently removed lesson, or vice versa. Once the last applicable grant is removed, its retired revision and cached downloads are inaccessible. Retired/unavailable removal asks for confirmation because it cannot necessarily be saved again. Already downloaded files cannot be recalled.

## Privacy and retention

`saved_lesson` and `saved_path` have account-only RLS, including for admins; submitted owner IDs are never used. New bookmarks require public approved content in the database trigger, and arbitrary private/draft/withdrawn targets cannot be added. Public catalogue/path queries use an anonymous content actor, so private saves do not broaden public results. Saved read helpers grant only exact approved versions and approved saved-path dependencies. Media originals remain protected by the existing asset API; authorised watermarked render routes can read the source internally.

Account export includes authored paths, goals/prerequisites, saved references and one's own editorial decisions. Account deletion cascades the parent's bookmarks. When a curated author account is erased, saved/shared historical revisions may retain anonymous ownership so retirement does not break another family's saved resource; unshared private drafts are erased. Contributions/licensing for parent publishing remain in later specs. Backup retention and production privacy/operator details remain deployment decisions.

No new cloud services, AI calls, payment processing, child assignments or tracking were added. Local tests use isolated PostgreSQL/storage and short-lived fixture accounts. UI tests exercise the actual publication/save/retirement/download/removal sequence and automated accessibility on desktop and phone; human usability testing and a full accessibility audit remain separate work.
