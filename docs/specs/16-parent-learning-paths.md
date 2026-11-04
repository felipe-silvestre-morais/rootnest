# Spec 16: Parent-created, adapted and shared learning paths

Any signed-in parent can make learning paths from lessons in their library, or adapt a published path. Paths live under **My paths** in My Library and are private until the parent chooses **Share with the community**.

*Revised 4 November 2026 at the owner's request (migration 0047):* administrators see and edit every parent path, private ones included. The path workshop lists them (filter "Made by: A parent", cards marked "By a parent" with the parent's account name). An admin's save changes the path in place, as the parent's own saves do: the parent's My paths and any plans follow, and the change is logged under "Changes since publishing". A shared path must still qualify to save. Admins can stop sharing a path but cannot share one; that stays the parent's choice. Moderators keep the rule below: they see a parent path only once it is shared. The privacy page and the parent screens now say "only you and Rootnest admins".

*Revised 4 November 2026 (migration 0045):* a parent's path has one version. **Save changes** edits it in place, and plans holding it follow. "Use this version again" is gone. A shared path stays shared when saved, so the save is refused unless every lesson is in Explore, the name and notes pass the text check and it has a tag; stop sharing first to save anything else.

*Revised 29 October 2026 at the owner's request:* paths are built from saved lessons; the subject filters the lessons on offer; the builder was redesigned; and parents can share paths without editorial approval.

## Building a path

- **Where lessons come from.** New lessons come only from the parent's library: lessons they saved from Explore, plus lessons they own. Lessons already in the path (for example, in an adapted copy) may stay. With an empty library, the builder explains that lessons have to be saved first and links to Explore.
- **The builder has three numbered steps:**
  1. **What is it about?** Path name, subject and ages. The subject is a row of choices showing how many lessons are saved for each.
  2. **Choose lessons and put them in order.** "Your saved {subject} lessons" lists only that subject's saved lessons, with an optional age filter and a search box once there are more than six. Beside it, "Your path" shows the order. When nothing is saved for the subject, the builder links to that subject in Explore and names the subjects where lessons are saved.
  3. **Optional notes:** summary, learning goal and "before you begin".
- **Reordering:** up and down arrows, a step-number menu, or drag and drop. Each has a keyboard and screen-reader route, and every move is announced.
- **Mismatches are labelled, not blocked:**
  - a lesson outside the path's ages: "Ages 6–9, outside this path's ages"
  - a lesson from another subject: "From History"
  - a retired lesson: "Retired from Explore" (it stops the path being shared)
- **Saving:** a sticky save bar shows the save state. Leaving with unsaved changes asks first, and unsaved edits are kept in the tab.
- **Adapting:** **Adapt this path**, on any published path from Rootnest or from a parent, makes a private copy that pins the same lesson versions. The copy names its source: "Adapted from … by Rootnest" or "… shared by a Rootnest parent". The original never changes.
- **Version history:** every save is a new sealed version that nobody can change. The page lists earlier versions with **Use this version again**. A save is checked against the version the parent started from, so another tab's save is never overwritten.
- **Limits:** 50 paths per account, 30 lessons per path, and 60 saves an hour.

## Sharing with the community (no editorial approval)

A path is a sequence of lessons that each passed editorial review, so sharing needs no further approval. **Share with the community** publishes the current version straight away if:

- every lesson in it is still published in Explore, and
- the name and notes pass the same screening as comments (no links, email addresses, phone numbers or listed offensive words), and
- a moderator has not stopped sharing this path.

Otherwise the builder lists what to fix.

- **How a shared path appears:** in **Learning paths** for everyone, with a "Made by" filter (Everyone, From Rootnest, Shared by parents) and the label "Shared by a Rootnest parent". The parent's name is never shown.
- **What other families can do:** save it, rate it, add it to My Plan, adapt it and report it.
- **Saving while shared:** each new version is shared automatically when it passes the checks. If it doesn't, families keep seeing the last shared version and the builder says why.
- **Stop sharing:** new families can no longer find the path. Families who saved or planned it keep that version.
- **Deleting a path that was ever shared:** it stops being shared and leaves My paths, but the shared versions stay for families using them. A path that was never shared is deleted completely. A path that is still in one of the parent's own child plans can't be deleted until it is removed from the plan.
- **Moderation:** reports on shared parent paths reach the moderation queue. A moderator can resolve a report with **Also stop sharing this path**. That blocks sharing for good, and the parent sees the moderator's note.
- **Deleting the account** stops sharing its paths. Versions other families saved or planned remain, without any link to the parent.
- **Search engines:** parent paths are left out of the sitemap and marked `noindex`. Community counts in the beta readiness report cover curated paths only.

## Permissions and data rules (enforced in PostgreSQL)

- **Path kind:** parent paths have `learning_path.kind='parent'`. Any path a non-administrator creates is a parent path.
- **Version rules:** versions start as private drafts and are sealed in the same transaction. A sealed version can change only its publication status, and only:
  - **share:** by the owner, under the rules above
  - **stop sharing:** by the owner or a moderator
  - **withdraw:** by a moderator, with a reason
- **Moderator powers:** `stop_sharing_path(path, reason)` is the only way to block sharing, and only moderators can call it. Moderators cannot read or change private parent paths; they act only on versions that have been shared.
- **Account download:** includes each path's kind, provenance and every version.

## Accessibility and errors

The builder targets WCAG 2.2 AA:
- labelled controls, visible focus and touch targets of at least 44 px
- radio-style subject choices
- announcements in a polite live region
- plain-language errors that say how to recover

## Out of scope

Parent-made lessons (they arrive with parent AI creation, Specs 23–24), editing together with another parent, public creator pages, and offering upgrades to newer lesson versions (Spec 19).
