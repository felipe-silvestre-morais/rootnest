# Spec 10 — Editorial review and curated publication

> Update, 4 November 2026: a lesson now has one version, and admins edit approved lessons in place. Rework happens through **Duplicate as a new lesson**, not a new revision. See the note at the top of Spec 19.

> Update, 4 November 2026: the review queue (`/admin/review`, admins and moderators) opens with counts for each list (waiting, published, approved but not public, withdrawn, decisions this week). The waiting queue has a search (title, tag, topic or subject), filters for subject, age and who made it, oldest or newest first, and 20 lessons a page; each row shows page 1, how long it has waited (red after 7 days) and whether you wrote it. Published, approved-but-private and withdrawn lessons show their latest 10, with **See all** opening the full list (`?view=published|private|withdrawn`) with the same search, filters and pages. Recent decisions show the latest 10; each opens in place to show who decided, when, the category, reason, checklist and sources, with a link to the lesson. **See all decisions** (`?view=decisions`) filters by decision and by "me", and searches by title. Submitting and taking a lesson back are the author's steps and are not listed as decisions. Moderators see "Another reviewer"; admins see the reviewer's name. Everything lives in the address, so Back works.

Implements roadmap 10 at the owner's request of 28 October 2026. PostgreSQL, no Supabase, ages 3–13, complete image pages (Spec 07), watermarked rendering (Spec 08) and the AI pilot (Spec 09) remain fixed. This spec covers lessons; learning-path publication follows in Spec 12 and parent submissions in Spec 20.

## Workflow

| From | Action | To | Who | Requires |
|---|---|---|---|---|
| draft | Submit for review | pending | lesson owner (admin author) | saved, complete lesson: title, goals, parent guidance, one or two image pages each with a description |
| pending | Return to draft | draft | owner | — |
| pending | Request changes | draft | moderator/admin | reason shown to the author |
| pending | Reject | rejected | moderator/admin | reason; the revision stays as history, rework happens in a new revision |
| pending | Approve | approved (private or public) | moderator/admin | complete checklist, sources or an explicit "no factual claims" confirmation, a successful PDF render, the exact revision version that was reviewed |
| approved private | Publish | approved public | moderator/admin | — |
| approved public | Unpublish | approved private | moderator/admin | reason (retirement: leaves catalogue discovery, existing pinned uses remain) |
| approved | Withdraw | withdrawn | moderator/admin | category (safety, legal/rights, factual error, quality, other) and reason; blocks all public serving |
| withdrawn | Reinstate | approved | admin | reason |

Pending revisions are read-only in Lesson Studio. Approval freezes the revision (Spec 04). A reviewer may approve a revision they authored, which suits a single-editor pilot; it is recorded as a self-review and shown in history. My call: it can become a hard rule once there is more than one editor.

## Quality checklist

Every item is required to approve: facts and numbers checked against sources; age suitability for the whole stated range (ages 3–5 activities rely on play and talk, not independent reading); page text, labels, counts and diagrams correct; safety, inclusion and no real people, brands or logos; rights and licences confirmed for every page image; print quality checked on the watermarked A4 preview, including greyscale; parent guidance and answers complete and consistent with the pages; accessibility descriptions accurate. AI-generated drafts show the AI badge, link to the AI trace for admins, and add the reviewer's own confirmation that AI output was checked line by line.

## Sources and rights records

Reviewers and authors record the sources used to verify facts on the revision (title, optional https link, note). Sources freeze with approval and are copied when a new revision is created. Page rights come from each image's provenance (origin, source and rights statement, licence) and are shown beside each page; the rights checklist item confirms them.

## Decision history

A database trigger records every status or visibility change in an append-only `editorial_event`: action, from/to status and visibility, actor, reason, checklist and source snapshot, withdrawal category and self-review flag, with the lesson title and revision number. It cannot be edited or deleted, apart from removing references when a lesson or account is erased. Authors see the history of their own lessons, and reviewers see everything.

## Database guarantees

Entering *approved* requires *pending*, a completed checklist supplied in the same transaction, image pages with descriptions referencing ready media, and at least one learning goal. Withdrawal, rejection, unpublishing and reviewer-returned drafts require reasons. Only reviewers change visibility or decide; only admins reinstate. Rejected revisions cannot be resubmitted. These rules hold even for direct SQL through the content role.

## Screens

**Review queue** (`/admin/review`, moderators and admins) lists pending lessons oldest first, then published, approved-private and withdrawn lessons, and recent decisions. **Review page** shows watermarked A4 previews, print checks, lesson data, page provenance, sources, history and the decision panel. Lesson Studio shows submit/return controls, the latest decision and reason, and a link to the review page.

## Out of scope

Public catalogue pages (Spec 11), path publication (Spec 12), community submissions and reports (Specs 14 and 20), notifications by email.

## Acceptance

Authors submit complete drafts; incomplete ones are refused with reasons. Reviewers request changes, reject or approve with a full checklist and sources. Approval renders a watermarked PDF and freezes the revision. Publishing makes the revision downloadable anonymously; unpublishing and withdrawal stop it, and reinstatement restores it. Parents cannot decide or flip visibility, even with direct SQL. Every transition appears in the history with actor and reason. Desktop and phone pages are accessible.
