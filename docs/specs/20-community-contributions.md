# Spec 20: Community submission, moderation and sharing

> Update, 4 November 2026 at the owner's request (migration 0047): administrators see and edit every parent lesson, unsubmitted drafts included, with their images. Lesson Studio lists them all (filter "Made by: A parent"). As for Rootnest's own lessons, a lesson waiting in review is edited after it goes back to draft. Moderators still see a parent's lesson only once it is submitted. The privacy page, contribution terms and parent screens now say a draft is private to the parent and Rootnest admins.

> Update, 4 November 2026: a lesson now has one version, and admins edit approved lessons in place. Rework happens through **Duplicate as a new lesson**, not a new revision. See the note at the top of Spec 19.

Parents can make their own lessons, submit them for editorial review and, once a Rootnest editor approves them, see them published in Explore with optional credit. Parent learning paths are already shared without approval (Spec 16). This spec adds parent lessons, rights terms, creator names and pages, and clear review status.

## Owner decisions (29 October 2026)

1. **Submissions:** parents submit their own lessons. Each one goes through the same editorial review and checklist as Rootnest lessons (Spec 10).
2. **Rights:** rights pass to Rootnest. On submission the parent confirms they made everything in the lesson, or have permission to assign it, and agrees that **when Rootnest publishes the lesson, all rights in it pass to Rootnest**. Until publication the lesson stays theirs and they can delete it. Rootnest keeps published lessons available after the parent deletes their account. The terms are versioned (`rootnest-contribution-2026-10`) and accepted per revision. *They are a draft and need legal review before launch.*
3. **Attribution:** parents may choose an optional public creator name (a pen name is fine), which is off by default. With a public name, contributions read "Made by {name}" and link to a creator page. Without one they read "Made by a Rootnest parent".

## Behaviour

- **My lessons** (in My Library) lists the parent's lessons with a plain status:
  - Draft
  - Waiting for review
  - Changes requested (with the editor's reason)
  - Not accepted (with the reason)
  - Approved
  - Published
  - Retired from Explore
  - Withdrawn (with the reason)

  **Make a lesson** opens the same lesson editor Rootnest editors use, without editorial tools: up to two complete page images with descriptions, learning goals, guidance and answers, A4 previews and print checks, saving and unsaved-change recovery.
- **Submit for review** first shows the contribution terms with two required confirmations: "I made these pages or have permission to use every image" and the rights transfer. While a lesson is waiting it can be taken back to draft. After a decision, the editor's reason is shown, and **Create a new revision** reworks it. Published lessons are improved through a new revision that is reviewed again.
- **Editors** see parent submissions in the review queue labelled "From a parent". They use the full checklist and approve, request changes or reject with a reason. A parent's unsubmitted drafts and uploads stay private, even from reviewers.
- **In paths:** published parent lessons appear in Explore and can be saved, planned and used in paths like any lesson. A parent's own approved lessons are offered in the path builder. Sharing a path that contains a lesson not yet published is refused, and the path says which lesson is waiting.
- **Creator name** (Account → Creator name): 2–40 characters, unique, screened like comments (no links, contact details or offensive words), and certain names are reserved. It is public only when the parent turns it on.
  - The creator page `/creators/{slug}` lists their published lessons and shared paths.
  - Moderators can hide a creator name with a reason. The parent sees the reason and can choose a new name.
- **Moderation:** reports on parent lessons reach the moderation queue as usual. Editors correct or withdraw lessons from the editorial page; shared paths can be stopped from a report (Spec 16).
- **Limits:**
  - 100 images and 40 lessons per parent account
  - 20 uploads and 60 saves an hour
  - the existing image checks (type, 8 MB, dimensions)

## Rules (PostgreSQL)

- **Contributed lessons:** any lesson created by a non-administrator has `lesson.contributed=true` and origin `human`, and this cannot change.
- **Submission:** draft → pending for a contributed lesson requires a contribution agreement for that exact revision.
- **Reviewer access:** reviewers cannot read contributed drafts that have never been submitted, or images used only by them.
- **Images:** parents may upload and manage only their own images.
- **Creator profiles:** readable publicly only when public and not hidden. Only the owner edits them, and only moderators hide them, using `hide_creator`.
- **Deleting an account:** removes drafts, unsubmitted uploads and the creator profile. Published lessons stay, credited "A Rootnest parent". Agreements keep their timestamp and terms version, without the link to the account.
- **Account download:** includes lessons, agreements and the creator profile.

## Out of scope

AI help for parents (Specs 23–24), payments to contributors, comments on creator pages, and following creators.
