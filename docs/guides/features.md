# Features

What Entrello does for parents and staff, with links to the specs behind each part. Back to the [README](../../README.md) · [documentation index](../README.md).

- [At a glance](#at-a-glance)
- [Screenshots](#screenshots)
- [Free and Premium](#free-and-premium)
- [Read-aloud audio](#read-aloud-audio)
- [Admin control centre](#admin-control-centre)
- [Subjects and suggestions](#subjects-and-suggestions)
- [Lesson tags and counts](#lesson-tags-and-counts)
- [Editorial review](#editorial-review)
- [AI pilot (admin only)](#ai-pilot-admin-only)
- [Ratings, reviews and reports](#ratings-reviews-and-reports)
- [Learning paths and My Library](#learning-paths-and-my-library)
- [My paths and My Plan](#my-paths-and-my-plan)
- [Progress, Continue learning and updates](#progress-continue-learning-and-updates)
- [Parent lessons and creator names](#parent-lessons-and-creator-names)

## At a glance

**For parents**

- Explore lessons by search, age (3–13), subject, time, activity type, difficulty, tag and maker.
- Open a lesson to read the teaching guidance and answers, zoom into its pages, and print or download watermarked A4 PDFs and page images.
- Share a lesson's link, see the paths that include it, and discover related lessons chosen by shared tags, topic, subject and age.
- Save lessons and paths to a private library, keeping the exact version saved.
- Build and share learning paths from saved or own lessons, and find paths by search, tag, age, subject or maker.
- Put lessons and paths on a private calendar, track progress, continue where they stopped, and review content updates.
- Contribute lessons for editorial review, with an optional public creator name.
- Rate, review and report lessons and paths, and suggest new subjects.
- Go Premium for every lesson, with answers and read-aloud audio.

**For administrators and editors**

- An admin control centre, including a Lesson Studio for two-sided A4 image lessons.
- Editorial review, with one version per lesson that admins can edit in place, plus curated path publishing.
- Free or Premium access for each lesson and path.
- Subject management with an illustration library, and a queue for parents' suggestions.
- Moderation, beta funnel and catalogue coverage tools.
- An optional admin-only AI pilot with budget limits, and read-aloud audio generation.

## Screenshots

| Home | Explore lessons |
|---|---|
| ![Entrello home page with a search box and lesson and path tabs](../screenshots/home.png) | ![Explore showing Geography lesson cards made by Entrello and by parents](../screenshots/explore-lessons.png) |

| Lesson page | Related lessons and paths |
|---|---|
| ![A lesson page with its A4 sheet, share, save and plan buttons, and tags](../screenshots/lesson.png) | ![The learning path containing a lesson, and a You might also like row](../screenshots/lesson-related.png) |

| Learning paths | A learning path |
|---|---|
| ![Learning path cards with stacked lesson previews](../screenshots/paths.png) | ![A learning path with its goal and ordered lessons](../screenshots/path.png) |

<img src="../screenshots/lesson-mobile.png" alt="The lesson page on a phone" width="280">

## Free and Premium

There are two kinds of parent account: free and Premium. Admins mark each lesson and path free or Premium; the default is free. Lessons and paths made by parents are always free. Staff (moderators and admins) count as Premium.

On a Premium lesson, a free parent or a signed-out visitor sees the card, title, description and details, and a protected page 1: the top third readable under a "PREMIUM PREVIEW" mark, the rest blurred behind a Go Premium band. Printing, downloads, answers, the other pages, read-aloud audio and adding the lesson to My Plan or to their own paths need Premium.

The [pricing page](http://127.0.0.1:3000/pricing) offers Premium at €6.99 a month or €59 a year, and shows a Creator plan as coming soon. Checkout is a mock for now: it always succeeds and takes no payment. Parents see and cancel their plan under My account.

## Read-aloud audio

Admins generate read-aloud audio for a lesson from its script in the lesson editor. Listening is Premium-only on every lesson. Audio requests and their cost show in the AI pilot alongside other AI requests.

## Admin control centre

Staff (moderators and administrators) see an **Admin** link in the site header that opens the [control centre](http://127.0.0.1:3000/admin). It gathers every staff tool, with live counts: editorial review, moderation, Lesson Studio and the AI pilot (administrators only), the path workshop and beta readiness. Every admin page carries a dark "Admin area" bar with links back to the control centre and to the family site. My account holds only parent settings, plus a single link to the control centre for staff.

## Subjects and suggestions

Parents choose **Suggest a new subject** next to the subject menu in Explore (`/suggest-subject`), and can see each decision there. Administrators open **Control centre → Subjects** to add a subject with its first topic, add more topics, and add or decline suggestions, with an optional note to the parent. Adding a subject also marks every matching open suggestion as added. A new subject appears in Explore once it has a published lesson.

Each subject has an illustration chosen from a library of 16 (the original seven, a general one, and Astronomy, Nature, Languages, Computing, Sport, Cooking, Building and Wellbeing), set when the subject is added and changeable later. It appears on the Explore subject tiles, path filters and lesson and path cards. The library lives in `src/features/subjects/illustrations.ts` and `SubjectArt`. Subject and topic changes, and decisions on suggestions, are restricted to administrators in the database too.

## Lesson tags and counts

A lesson has up to 10 tags, and at least one is required to submit it for review. Tags are versioned with the lesson, match in the Explore search box, and each tag on a lesson page opens Explore filtered by it (`?tag=`). Lesson pages show anonymous totals for prints (the **Print lesson** button), downloads and saves; browsers that ask not to be tracked are not counted. Clicking a page opens it at print resolution with zoom and pan.

## Editorial review

Lessons reach families only after review. In Lesson Studio, **Submit for review** sends a saved, complete draft to the [review queue](http://127.0.0.1:3000/admin/review), which moderators and admins can open. On the review page a reviewer:

- sees the watermarked A4 sheets, the print check, the lesson data and each page's rights;
- records the sources used to check the facts;
- requests changes or rejects with a reason, or approves after confirming every checklist item.

Approval renders the PDF, freezes the revision and can publish it straight away. Published lessons can be unpublished (with a reason) or withdrawn (with a category and reason), which stops every public preview and download. Admins can reinstate a withdrawn lesson. The database enforces these rules and records every step in an append-only history. Grant review access with `npm run account:role -- EMAIL moderator`. See [Spec 10](../specs/10-editorial-review.md).

## AI pilot (admin only)

The [AI pilot](http://127.0.0.1:3000/admin/ai) turns a short lesson request into a private AI draft. An image model draws each complete page from the request (page 2 with page 1 attached), then a text model reads the finished pages and writes the lesson data (title, goals, guidance, answers and a read-aloud script). It can also plan learning paths, write details for uploaded pages, redraw a page and draw path covers. The same safety rules go with every call, and moderation checks the request, every image and every piece of generated text. See [AI generation](../architecture/03-ai-generation.md). Every call is traced with its prompts, response, tokens, cost and latency, and both requests and calls export as CSV for analysis. Drafts open in Lesson Studio marked as unreviewed AI drafts.

The pilot is off by default. For offline local use, set `AI_PILOT_ENABLED=true` and `AI_PROVIDER=fake` in `.env.local`, restart the app, and run the worker:

```powershell
npm run ai:worker -- --watch
```

For real generation, set `AI_PROVIDER=openai` and `OPENAI_API_KEY`. Model ids, prices, the monthly budget (default $25), the per-request cap (default $1.50) and image quality are configurable; see `.env.example` and [Spec 09](../specs/09-admin-ai-pilot.md). Admins can pause the pilot instantly from its page.

## Ratings, reviews and reports

Signed-in parents rate lessons and paths from 1 to 5 stars with an optional comment, and report problems from any lesson or path page. Comments with links, contact details or unkind words wait for a moderator; their stars count straight away. Moderators and admins work through [Moderation](http://127.0.0.1:3000/admin/moderation) and see coverage, open items and anonymous daily totals at [Beta readiness](http://127.0.0.1:3000/admin/beta). The database refuses self-rating, duplicates and ratings or reports on content the parent cannot open.

## Learning paths and My Library

Browse [Learning paths](http://127.0.0.1:3000/paths) from Explore. Admins assemble ordered paths at [Path workshop](http://127.0.0.1:3000/admin/paths), which finds any path by search, state, subject, age, length and what it still needs, shown as cards. Each path has one version: an admin edits a published path in place and can add new lessons to it, and families see the change at once. **Duplicate as a new path** makes a separate draft. Sign in to save lessons or paths, then find them in [My Library](http://127.0.0.1:3000/library). Retired saved content remains accessible; withdrawn content is blocked. See [path and library operations](../operations/paths-and-library.md).

## My paths and My Plan

Any signed-in parent can make a learning path at [My paths](http://127.0.0.1:3000/my-paths) from lessons saved in their library, filtered by the subject they choose. Parents can't copy Entrello's or other parents' paths or lessons. Reorder lessons with the arrows, a step-number menu or drag-and-drop. Saving changes the path in place; a shared path must still qualify for sharing to save. **Share with the community** publishes a path straight away, without editorial approval, when every lesson is published and its text passes comment screening; it then appears in Learning paths as "Shared by a Entrello parent". Moderators can stop sharing from a report.

[My Plan](http://127.0.0.1:3000/plan) holds optional child profiles (nickname, learning age 3–13 and a card colour, nothing more) and one active plan per child. **Add to my child's plan** on lesson and path pages adds the exact version; removing offers Undo. Only the parent account can see children and plans. Its own paths and lessons are also visible to Entrello administrators, who can edit them (moderators cannot see private ones). See [Spec 16](../specs/16-parent-learning-paths.md) and [Spec 17](../specs/17-child-profiles-and-planning.md).

## Progress, Continue learning and updates

[My Plan](http://127.0.0.1:3000/plan) is one calendar per account. Drag saved or self-made lessons onto a day, or use **Pick a day** with a date and clock time; a learning path fills the weekdays you choose. **Mark done** records a completion (with Undo), and **Do it again** reopens a lesson without losing its history. A change to a lesson or path shows straight away: new path lessons wait for a day, and done or scheduled lessons stay.

## Parent lessons and creator names

Parents make their own lessons at [My lessons](http://127.0.0.1:3000/my-lessons), using the Lesson Studio editor without the editorial tools. **Submit for review** asks them to confirm the work is theirs and to agree that rights pass to Entrello when it is published (draft [terms](http://127.0.0.1:3000/contribution-terms); legal review needed). Editors see these lessons in the review queue as "From a parent" and use the usual checklist. Parents see each decision and its reason on My lessons. Reviewers never see a parent's unsubmitted drafts or uploads. An optional public creator name (Account → Creator name) credits published lessons and shared paths and opens a creator page at `/creators/<name>`; moderators can hide a name with a reason. See [Spec 20](../specs/20-community-contributions.md).
