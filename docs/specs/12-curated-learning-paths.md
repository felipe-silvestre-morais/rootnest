# Spec 12 — Curated learning paths

> Revised 30 October 2026: paths carry 1–10 tags (needed to publish or share, and included in the text check for shared paths). Parents can search paths and filter by tag. The path page shows lessons as an illustrated trail of lesson cards, with similar paths below. The Adapt button is hidden for now; adapting still works through the API.

Build on completed Specs 08–11. Admins assemble ordered paths from exact approved/public lesson revisions, including cross-subject reuse. Metadata: title, summary, primary subject, ages 3–13, learning goal and prerequisites. Every lesson must cover the path's entire age range. No logical lesson repeats. Draft saves are atomic with optimistic conflict protection, bounded to 1–30 lessons. Keyboard Move up/down and remove controls make order explicit.

Admins edit at /admin/paths; reviewers/admins publish after confirming sequence, age fit and learning goal. Publishing locks dependencies, validates contiguous positions, freezes the exact revision and records an append-only decision. New revisions copy prior content; approved content is never rewritten. Unpublish/withdraw require reasons; republishing validates dependencies again. Withdrawal stops public/saved serving; retirement leaves authorised existing library uses available. Single-editor self-review is explicit, matching Spec 10's pilot rule.

Parents discover paths at /paths with visible age/subject choices, and a link from Explore. Detail shows the goal, prerequisites, ages, lesson count, total time and ordered lessons with subject, duration and preview/open links. These links open the exact pinned lesson revision, not an automatically newer version. Hidden/unapproved paths never appear; public paths disappear when a dependency is withdrawn or unpublished. No child profiles, completion, assignment, AI calls or merged path PDF are implied.

Use the existing blue/lavender/peach/yellow identity and fonts, spacious mobile layouts, accessible labelled controls, clear empty/error states and no parent discovery dropdowns. Admin UI has save/decision feedback and read-only revision history. Existing complete-image lesson pages and watermarked downloads remain unchanged.

Verify admin/parent boundaries, RLS, ordering/deduplication, age fit, stale writes, frozen copies, publication dependency races, pinned links and withdrawal/retirement on real PostgreSQL, plus desktop/mobile public/admin journeys.
