# Spec 04 — Relational model, revisions and access boundaries

> Update, 4 November 2026: a lesson now has one version, and admins edit approved lessons in place. Rework happens through **Duplicate as a new lesson**, not a new revision. See the note at the top of Spec 19.

Owner authorised implementation on 28 October 2026. PostgreSQL is fixed; hosting remains deferred and Supabase is excluded.

## Scope

Implement versioned SQL migrations, typed Drizzle table definitions, local development fixtures spanning ages 3–13, revision pinning, database constraints and an explicit server-side ownership boundary. This is the data foundation; public catalogue integration and authoring screens remain in later specs.

Core relationships: Subject 1:N Topic; Topic 1:N Lesson; Lesson 1:N LessonRevision; LessonRevision 1:1–2 LessonPage; Subject 1:N LearningPath; LearningPath 1:N PathRevision; PathRevision 1:N PathItem; PathItem N:1 exact LessonRevision. A path may reuse lessons from other subjects. One logical lesson may not repeat within a single path revision. Optional audio is a reserved asset role, not a new lesson or implemented audio feature.

## Invariants

- Age ranges stay within 3–13, minimum <= maximum. Page numbers are 1 or 2, unique within a revision; publishing requires one or two pages. Each new page pins one complete image asset and an accessibility description. Earlier structured JSON pages are retained only as legacy history.
- Visibility (private/public) is separate from draft/pending/approved/rejected/withdrawn workflow. Public resources require an approved revision. Ordinary parents cannot approve their own or others' work.
- Once approved, educational payload, pages and item order are immutable. Withdrawal can change availability without rewriting the frozen educational record. Updates create a new revision.
- Published paths reference only approved public lesson revisions; private path items can use the owner's private lessons or public approved lessons. Existing paths pin exact versions.
- Parent ownership is enforced through authenticated transaction context and PostgreSQL row-level policies using a non-bypass content role. Context is set from a verified session on the server, never from a submitted owner ID. Runtime authentication privileges are separate from content access.
- Moderators/admins can review content; only administrators manage taxonomy. Role assignment is operator-only and cannot come from signup/profile JSON.
- No private row is publicly readable. A withdrawn revision is not publicly served even when an existing path pins it. Direct owner deletion of referenced/frozen content is restricted.

## Delivery

Migrations run with a separately configured migration connection and a lock/checksum history. Runtime uses least-privilege local credentials. Fixtures run only in development or an isolated test database and are labelled development examples, never silently published as reviewed material. Integration tests use a dedicated database, transactions and the actual non-bypass content role to verify both allowed and denied operations.

Later child profiles, curricula, saved resources, reviews, object storage and AI requests are not prebuilt here. Foreign-key ownership and revision conventions defined here apply when those features arrive.
