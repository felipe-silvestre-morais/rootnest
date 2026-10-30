# Spec 14 — Ratings, reviews and content reports

Builds on Specs 08–13. Parents tell each other which lessons and paths work, and tell Rootnest when something is wrong.

## Ratings and reviews

- Verified, signed-in parents rate a published lesson or learning path from 1 to 5 stars, with an optional comment of up to 1,000 characters.
- One rating per account per resource (lesson or path identity, not revision). Saving again updates it; parents can remove their own rating at any time. The revision they saw is recorded.
- Self-rating is impossible: the account that owns the lesson or path is refused by the database, not only by the interface.
- Only content the parent can read can be rated: approved public content, or an approved revision they saved (Spec 13). Drafts, withdrawn content and unsaved retired content cannot be rated.
- Summaries show the average (one decimal), the number of ratings and a five-bar distribution. Cards show a compact "★ 4.6 (12)" when a resource has ratings. "No ratings yet" otherwise.
- Comments are shown as "A Rootnest parent" with the month and year. No names, emails or account ids are shown or returned by public queries.

## Abuse controls and moderation

- Comments are screened in PostgreSQL. A comment containing a link, an email address, a phone number or a listed offensive word is **held**: its stars count, but the text is shown only to its author ("waiting for a quick check") until a moderator publishes it.
- Moderators and admins can **publish** a held comment or **hide** any review with a reason. Hidden reviews are excluded from summaries and shown only to their author with a plain note. Editing a hidden review sends it back for a check.
- Parents can report a review (abusive, personal information, spam, other). Reporting is limited to reviews the parent can see.
- Write rate limits: 20 rating saves and 10 reports per account per hour. Repeated open reports of the same thing by one account are refused politely.

## Content reports

- From every lesson and path page, signed-in parents can report a problem: a factual error, not suitable for the age, inappropriate content, a safety concern, a rights or copyright concern, a printing or download problem, or something else. Details up to 2,000 characters; required for "something else".
- Signed-out visitors see a sign-in route instead of a fake success.
- Reports go to the moderation queue (`/admin/moderation`) for moderators and admins, newest first, with the exact revision reported. Moderators resolve or dismiss with a note. A lesson report links to the editorial review page, where Spec 10's withdrawal flow removes the lesson. A review report can hide the review in the same step.
- Reporters can read only their own reports; moderators can read all. Decisions cannot be undone silently: a resolved report stays resolved.

## Privacy

- Account export includes the parent's own ratings, comments and reports. Account deletion deletes their ratings; their reports remain for moderation without the reporter link.
- No child data is collected. Free text is moderated and never sent to an AI provider.

## Verification

Real PostgreSQL tests for uniqueness under races, self-rating refusal, readable-only targets, screening, hidden exclusion, moderator-only decisions, reporter isolation, export and deletion; desktop and mobile browser journeys with axe for rating, reporting and moderation.
