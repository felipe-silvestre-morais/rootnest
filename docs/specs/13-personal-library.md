# Spec 13 — Personal library

> Update, 4 November 2026: a lesson now has one version, and admins edit approved lessons in place. Rework happens through **Duplicate as a new lesson**, not a new revision. See the note at the top of Spec 19.

> Revised 30 October 2026: My Library has two sections, Saved and Made by you, each with Lessons and Learning paths tabs showing one grid of the shared lesson or path cards at a time. `/my-lessons` and `/my-paths` redirect to Made by you.

Verified parents save/remove public approved lessons and paths. Each account has unique lesson/path bookmarks with an exact saved revision and title snapshot; repeated saves are idempotent. My Library is protected, offers Lessons/Learning paths filters and clear empty states, and shows age/time/count facts. Saving does not create a child plan or progress record.

Saved versions stay explicit. If a newer public revision exists, show a review link and an explicit Save latest version action; do not silently mutate a saved version. Approved but unpublished (retired) content remains accessible to parents who already saved it, including a saved path's exact nonwithdrawn lesson dependencies. Withdrawal blocks serving immediately even through previously cached render URLs. Unavailable bookmarks stay visible with a generic availability message and removal control, without exposing private draft metadata. Removing the last applicable save revokes its private access. Anonymous users and other parents cannot read or modify a library, including by submitted owner IDs.

Add Save controls to lesson/path details and cards. Signed-out users receive a clear sign-in route rather than a fake success. Loading, success/error and saved states use plain language. Removal is immediate with recovery guidance; retired/unavailable removal asks for confirmation because it may not be possible to save again. Account export includes one's own saved references; account deletion cascades bookmarks. No child data is collected.

RLS helpers grant only exact approved saved revisions, never drafts or withdrawn content. Media sources remain private; the existing authorised watermarked render route is reused. Public catalogue queries always use the anonymous actor so saves never expand public results. Tests cover isolation, duplicate races, update availability, retired access, withdrawal, path dependency grants, revocation after remove, export and account deletion.
