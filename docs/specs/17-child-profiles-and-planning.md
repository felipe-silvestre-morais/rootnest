# Spec 17 — My Plan: one calendar per account

> Update, 4 November 2026: a lesson now has one version, and admins edit approved lessons in place. Rework happens through **Duplicate as a new lesson**, not a new revision. See the note at the top of Spec 19.

Parents can keep one private calendar of lessons and learning paths. Browsing, downloading, saving and making paths never require it. There are no child profiles: Entrello stores nothing about a child. Migration 0037 removed them, merging every child's plans into one, combining duplicates and keeping all progress.

## What is kept

- **One plan per parent account,** created with its first item. Row-level security restricts it to that account. Moderators and administrators cannot read it.
- **Entries** each refer to exactly one lesson revision or one learning-path revision, enforced with checked composite foreign keys and an exactly-one check. A lesson or path is in the plan once. Limit: 300 entries.
- **Assignments** (Spec 18) are the lessons of each entry. Each may have a `scheduled_for` date and clock time, stored as wall-clock time with no time zone, so a lesson planned for 16:00 stays at 16:00. Parents change it only through `schedule_assignment`.
- **Where this never goes:** server logs, funnel totals (which count only "added to a plan", with no account or resource), AI prompts and public pages.
- **Deletion and export:** deleting the account deletes the plan. Account export includes every entry, date and completion.

## What can be added

- published public lessons and paths
- the parent's own paths (Spec 16), pinned to a saved revision
- the parent's own lessons, before review. They stay private, open in My lessons and can be marked done. Deleting the lesson removes it from the plan.

Entries pin the exact revision; explicit upgrades are Spec 19. Retired content stays usable. Withdrawn content shows as unavailable.

## My Plan (`/plan`)

- **Up next:** the soonest lesson from today on, with its day, time and length, and Start. With nothing dated, the first lesson waiting for a day.
- **Calendar:** a week of seven days starting on Monday, today highlighted, with arrows, Today, and a Month view. Cards show time, title and length. Opening a card offers Start, Mark done, Do it again, a new day and time, Remove from calendar, and Remove from My Plan.
- **Dragging:** cards move between days and keep their clock time. Anything new dropped on a day starts at 16:00. Every drag has a button alternative, for phones and keyboards.
- **Past days:** faded, with "Move to another day". Never red, never "overdue".
- **Add to your calendar:** one grid of short cards under the calendar, with the tabs In My Plan, Saved and Made by you. In My Plan holds lessons waiting for a day and each learning path with its progress, Pick days and Remove. Items already in the plan leave Saved and Made by you. A path's newer version and earlier lessons open in a dialog.
- **Learning paths:** a start date, weekdays and a time fill the calendar in order with the lessons still to do. Each can then move on its own. Choosing days again re-fills what is left.
- **Undo** follows moving, marking done and removing. No reminders or emails.
- **Adding elsewhere:** lesson and path pages and My paths offer **Add to My Plan**, and saved cards in My Library offer **Add to plan** beside Remove. Each then shows **In My Plan**. Old `/plan/...` addresses redirect to `/plan`.

## Verification

Integration tests cover isolation between parents and from reviewers, the exactly-one and duplicate checks, refusal of other parents' drafts and paths, revision pinning, path deletion being blocked while planned, dates kept exactly, path filling, own unreviewed lessons, and account deletion. End-to-end tests cover adding, picking a day and time, dragging, path filling, undo, updates, export, and axe and phone-width checks.
