# 2. Data model

This page explains Entrello's main records (subjects, lessons, paths, plans and the rest), how they relate, and the rules the database enforces on them. Table and column names are exactly as in PostgreSQL. The schema is built by the SQL files in `migrations/`, and `src/server/db/schema.ts` mirrors part of it for Drizzle.

The tables fall into eight areas:

| Area | Main tables | Section |
|---|---|---|
| Accounts | `auth_user`, `app_profile`, `auth_session` | [2.1](#21-accounts-and-roles) |
| Subjects | `subject`, `topic`, `subject_suggestion` | [2.2](#22-subjects-and-topics) |
| Lessons | `lesson`, `lesson_revision`, `lesson_page`, `media_asset` | [2.3](#23-lessons) |
| Review | `editorial_event`, `revision_source`, `contribution_agreement` | [2.4](#24-the-editorial-lifecycle) |
| Paths | `learning_path`, `path_revision`, `path_item`, `path_planned_lesson` | [2.5](#25-learning-paths) |
| Library and plan | `saved_lesson`, `saved_path`, `curriculum`, `curriculum_entry`, `assigned_lesson`, `lesson_completion` | [2.6](#26-library-and-my-plan) |
| Community | `resource_review`, `content_report`, `creator_profile` | [2.7](#27-community) |
| Premium | `subscription`, `subscription_event` | [2.75](#275-premium-access-and-subscriptions) |
| AI | `generation_request`, `generation_attempt`, `ai_pilot_control` | [3. AI generation](03-ai-generation.md) |

## 2.0 The big picture

```mermaid
erDiagram
  subject ||--o{ topic : has
  topic ||--o{ lesson : "primary topic of"
  lesson ||--|{ lesson_revision : "content lives in"
  lesson_revision ||--o{ lesson_page : "1–2 A4 pages"
  lesson_page }o--|| media_asset : "image"
  subject ||--o{ learning_path : "primary subject of"
  learning_path ||--|{ path_revision : "content lives in"
  path_revision ||--o{ path_item : "ordered lessons"
  path_item }o--|| lesson_revision : "points at"
  learning_path ||--o{ path_planned_lesson : "lessons still to make"
  auth_user ||--|| app_profile : "role"
  auth_user ||--o{ lesson : owns
  auth_user ||--o{ learning_path : owns
  auth_user ||--o{ saved_lesson : saves
  auth_user ||--o{ saved_path : saves
  auth_user ||--o| curriculum : "My Plan"
  curriculum ||--o{ curriculum_entry : holds
  curriculum_entry ||--o{ assigned_lesson : "expands into"
  assigned_lesson ||--o{ lesson_completion : "done"
```

**Identity and version.** A lesson and a path are each split in two:

- **The identity** (`lesson`, `learning_path`) never changes meaning. It holds who owns it, where it sits in the catalogue, and where it came from.
- **The version** (`lesson_revision`, `path_revision`) holds the content, the ages and the editorial state.

Saves, plans, paths and reports point at **both** with a composite foreign key, such as `(lesson_id, lesson_revision_id)`, so they always refer to a version of the right lesson.

Since migrations 0043 and 0045 there is **one version per lesson and one per path**. Admins change approved content in place, and each change is logged in `lesson_change` or `path_change`. `revision_number` remains, but new revisions are no longer created. **Duplicate** makes a new lesson or path instead.

## 2.1 Accounts and roles

```mermaid
erDiagram
  auth_user ||--|| app_profile : has
  auth_user ||--o{ auth_session : "signed in"
  auth_user ||--o{ auth_account : "password login"
  auth_user ||--o{ auth_email_outbox : "emails waiting"
  auth_user ||--o| creator_profile : "public name"
  app_profile {
    text user_id PK
    text role "parent | moderator | admin"
  }
```

- **`auth_*`** tables belong to Better Auth: users, password accounts, sessions, verification tokens and rate limits. Their columns use camelCase because Better Auth expects it.
- **`app_profile.role`** is Entrello's own role. Everyone starts as a `parent`.
  - `moderator` can review lessons and moderate.
  - `admin` can do everything, including Lesson Studio, the AI pilot, subjects and curated paths.

| Can… | parent | moderator | admin |
|---|:-:|:-:|:-:|
| Browse, save, plan, rate, report | ✓ | ✓ | ✓ |
| Make own lessons and paths, submit lessons | ✓ | ✓ | ✓ |
| Review and publish lessons, moderate | | ✓ | ✓ |
| Lesson Studio, AI pilot, subjects, curated paths | | | ✓ |

- **Account deletion** erases the user. Their sessions, saves and plan are removed with them (`ON DELETE CASCADE`). Lessons and paths that remain, such as published contributions whose rights passed to Entrello, keep existing with `owner_id` set to null (`ON DELETE SET NULL`).

## 2.2 Subjects and topics

```mermaid
erDiagram
  subject ||--o{ topic : has
  subject ||--o{ subject_suggestion : "added from"
  subject {
    text id PK "slug such as maths"
    text name
    text description
    text icon "illustration key"
  }
  topic {
    uuid id PK
    text subject_id FK
    text slug "unique within the subject"
    text title
  }
```

- **Subject** is the top-level catalogue area (Maths, Nature, Languages…). Its `id` is a readable slug. `icon` picks one of 16 illustrations in `src/features/subjects/illustrations.ts`.
- **Topic** sits inside one subject. A lesson has exactly one **primary topic**, and through it one subject.
- A subject appears in Explore only once it has a published lesson.
- **`subject_suggestion`** is a parent's idea for a new subject, with `status` `open`, `added` or `declined` and an optional note back to the parent.
- Only admins may change subjects and topics. RLS enforces this too.

## 2.3 Lessons

```mermaid
erDiagram
  lesson ||--|{ lesson_revision : "version"
  lesson_revision ||--o{ lesson_page : pages
  lesson_revision ||--o{ revision_asset : "may use"
  revision_asset }o--|| media_asset : asset
  lesson_page }o--|| media_asset : image
  lesson_revision ||--o{ lesson_render : "cached files"
  lesson_revision ||--o| lesson_narration : "read-aloud"
  lesson_revision ||--o{ revision_source : "fact sources"
  lesson ||--o{ lesson_change : "in-place edits"
  lesson ||--o| lesson_stat : "prints, downloads"
  lesson {
    uuid id PK
    text owner_id "null after erasure"
    uuid primary_topic_id FK
    text origin "human | ai | platform"
    bool contributed "made by a parent"
  }
  lesson_revision {
    uuid id PK
    uuid lesson_id FK
    text title
    text description
    smallint age_min "3–13"
    smallint age_max
    text difficulty "introductory | developing | challenging"
    text activity_type "explain, explain-practise, hands-on, puzzle, colouring, quiz"
    smallint minutes
    jsonb objectives
    text parent_guidance
    jsonb answers
    jsonb tags "up to 10"
    jsonb prerequisites
    content_status status
    content_visibility visibility
    timestamptz approved_at
    int edit_version "optimistic locking"
  }
  lesson_page {
    uuid id PK
    uuid revision_id FK
    int page_number "1 or 2"
    text orientation "portrait | landscape"
    uuid asset_id FK
    text alt_text
  }
```

**What a lesson is.** A printable activity for a parent and child: one or two complete **A4 image pages**, plus the teaching data around them (goals, parent guidance, answers, time, tags).

- **`lesson`** holds the identity.
  - `origin` says who made it: `human`, `ai` (the AI pilot) or `platform` (seed data).
  - `contributed` marks a parent's submission.
- **`lesson_revision`** holds everything shown to families.
  - `edit_version` prevents lost updates. A save with an old version is rejected with "Someone saved a newer version".
- **`lesson_page`** is one A4 sheet. Its image is a `media_asset`. `revision_asset` lists every asset the revision may use, which is why `lesson_page` has a composite key into it.
- **`media_asset`** is an uploaded or AI-made image, stored privately. It records:
  - `origin`: `human`, `ai` or `licensed`
  - `rights` and `licence`
  - a checksum and size
  - `state`: `pending` until the upload finishes, then `ready`
- **`lesson_render`** caches generated files (`pdf`, `guide`, `page-1`, `preview-1`, `card-1`…) by fingerprint.
- **`lesson_narration`** holds the read-aloud `script` for AI lessons, and the audio made from it. `audio_script` records which script the audio matches.
- **`revision_source`** lists the sources a reviewer used to check facts.
- **`lesson_stat`** and **`lesson_stat_day`** count prints and downloads anonymously.

## 2.4 The editorial lifecycle

A lesson has two independent switches:

- **`status`** (`content_status`): `draft`, `pending`, `approved`, `rejected` or `withdrawn`
- **`visibility`** (`content_visibility`): `private` or `public`

**Published** means `approved` + `public`.

```mermaid
stateDiagram-v2
  [*] --> draft: create (studio, My lessons or AI)
  draft --> pending: submit for review<br/>(needs tags, pages, agreement if a parent)
  pending --> draft: changes requested / returned
  pending --> rejected: reject with reason
  pending --> approved: approve with full checklist
  approved --> approved: publish (visibility public)<br/>or unpublish (private)
  approved --> withdrawn: withdraw with category and reason
  withdrawn --> approved: reinstate (admin)
  rejected --> [*]
```

Triggers in the database enforce these rules, so the service layer cannot skip them:

- **Allowed moves only.** `guard_editorial_transition` refuses any other change. Each move must carry a note set with `set_config('entrello.editorial', …)`, holding the action, reason and checklist.
- **History.** Every change writes a row to the append-only `editorial_event` table.
- **Approved means frozen.** Only an admin's marked in-place edit can change an approved lesson, and it is logged in `lesson_change`.
- **Parent submissions.** A `contributed` lesson needs a `contribution_agreement` (own work, rights transfer, terms version) before it can be approved.
- **Withdrawn content is blocked everywhere.** Saves and plans that point at a withdrawn lesson can no longer open it. A lesson that is only unpublished (approved but private) stays usable from saves and plans that already hold it.

## 2.5 Learning paths

A **learning path** is an ordered set of lessons with a goal, for an age range.

```mermaid
erDiagram
  learning_path ||--|{ path_revision : version
  path_revision ||--o{ path_item : "ordered lessons"
  path_item }o--|| lesson_revision : lesson
  learning_path ||--o{ path_planned_lesson : "planned (AI paths)"
  path_planned_lesson }o--o| generation_request : "being generated by"
  path_planned_lesson }o--o| topic : topic
  learning_path ||--o| path_publish_request : "waiting to publish"
  learning_path ||--o{ path_event : history
  learning_path ||--o{ path_change : "in-place edits"
  learning_path |o--o{ learning_path : "adapted from"
  path_revision }o--o| media_asset : cover
  learning_path {
    uuid id PK
    text owner_id
    text subject_id FK
    text kind "curated | parent"
    uuid adapted_from_path_id
    timestamptz removed_at "deleted"
  }
  path_revision {
    uuid id PK
    uuid path_id FK
    text title
    text goal
    smallint age_min
    smallint age_max
    jsonb tags
    jsonb prerequisites
    content_status status
    content_visibility visibility
    uuid cover_asset_id
  }
  path_item {
    uuid path_revision_id FK
    uuid lesson_id
    uuid lesson_revision_id
    int position
  }
```

**Two kinds of path:**

| | Curated (`kind = 'curated'`) | Parent (`kind = 'parent'`) |
|---|---|---|
| Made by | Admins, in the path workshop, by hand or by AI | Any parent, at My paths, from their library or by adapting a path |
| Published by | An admin: **Publish** | The parent: **Share with the community**. It skips review, but every lesson must be published and the text must pass comment screening |
| Shown as | Entrello path | "Shared by a Entrello parent" |

**Rules:**

- **Up to 30 lessons.** Each lesson can appear only once, and every lesson must cover the **whole** age range of the path. The path's `age_min` and `age_max` must sit inside each lesson's ages.
- **Planned lessons (AI paths).** An AI-made path starts with no `path_item` rows, only `path_planned_lesson` rows: a title, a description and the lesson studio choices (type, difficulty, pages…).
  - Each one is generated as its own AI lesson request and reviewed like any other lesson.
  - On **Publish**, planned lessons whose lessons are published join the path after its existing lessons, in order. Then the planned rows are deleted.
- **Waiting to publish.** If lessons are still in review, `path_publish_request` records that the admin asked to publish, and the path publishes itself once they are approved.
- **Adapting.** `adapted_from_*` keeps the source path and its title for attribution.
- **Deleting.** Deleting a path sets `removed_at`. Families who saved or planned it keep it.

## 2.6 Library and My Plan

```mermaid
erDiagram
  auth_user ||--o{ saved_lesson : saves
  auth_user ||--o{ saved_path : saves
  saved_lesson }o--|| lesson_revision : "exact version"
  saved_path }o--|| path_revision : "exact version"
  auth_user ||--o| curriculum : "one calendar"
  curriculum ||--o{ curriculum_entry : "lessons and paths added"
  curriculum_entry }o--o| lesson_revision : "a lesson, or"
  curriculum_entry }o--o| path_revision : "a path"
  curriculum_entry ||--o{ assigned_lesson : "its lessons"
  assigned_lesson }o--|| lesson_revision : lesson
  assigned_lesson ||--o{ lesson_completion : "times done"
  assigned_lesson {
    uuid id PK
    uuid entry_id FK
    int position
    timestamp scheduled_for "family wall-clock, no time zone"
    timestamptz retired_at
    timestamptz reopened_at "Do it again"
  }
```

- **My Library.** `saved_lesson` and `saved_path` keep the exact version and title saved. Retired content stays usable from the library, and withdrawn content is blocked.
- **My Plan** is one calendar per account (`curriculum`, migration 0037). Child profiles were merged away.
  - A **`curriculum_entry`** is something the parent added: exactly one lesson **or** one path.
  - Each entry has **`assigned_lesson`** rows: one for a lesson, or one per lesson for a path. These carry the calendar date (`scheduled_for`) and the order.
- **Following a changing path.** When a path changes, its entries' assignments follow it (migration 0045):
  - new lessons wait for a day;
  - lessons that left the path go, unless they are scheduled or done;
  - done lessons stay as history.
- **`lesson_completion`** records each **Mark done**. **Do it again** sets `reopened_at` and keeps the earlier completions.
- **Privacy.** Only the parent can read their plan. Reviewers and admins can't.

## 2.7 Community

```mermaid
erDiagram
  auth_user ||--o{ resource_review : writes
  resource_review }o--o| lesson : "about a lesson, or"
  resource_review }o--o| learning_path : "a path"
  auth_user ||--o{ content_report : reports
  content_report }o--o| lesson_revision : about
  content_report }o--o| path_revision : about
  content_report }o--o| resource_review : about
  auth_user ||--o| creator_profile : "public name"
```

- **`resource_review`** is a 1–5 star rating with an optional comment on a lesson or a path. `state` is:
  - `visible`;
  - `held` for a moderator, when the comment has links, contact details or unkind words;
  - `hidden` by a moderator.

  The database refuses self-ratings, duplicates, and ratings on content the parent can't open.
- **`content_report`** is a problem report about a lesson, a path or a review. It is `open` until a moderator marks it `resolved` or `dismissed`.
- **`creator_profile`** is an optional public name, at `/creators/<slug>`, credited on published lessons and shared paths. Moderators can hide it with a reason.

## 2.75 Premium access and subscriptions

Added by migration 0071 (November 2026).

- **`lesson.premium`** and **`learning_path.premium`** are stored on the identity rows and default to `false`.
  - Only an admin can change them; the trigger `guard_premium_flag` enforces this.
  - Lessons made by parents (`contributed`) and parents' own paths (`kind='parent'`) can never be premium. CHECK constraints enforce this.
- **`subscription`** holds one row per subscription. A user has at most one `active` row (partial unique index). Columns:
  - `plan`: `premium`
  - `billing_interval`: `month` | `year`
  - `status`: `active` | `canceled`
  - `provider`: `mock` today, `stripe` later; `provider_ref`
  - `started_at`, `current_period_end`, `canceled_at`
- **`subscription_event`** is an append-only log of `subscribed` and `canceled` events. `detail` records the price and currency at that moment.
- Parents read only their own rows. Writes go through `subscribe_premium(interval)` and `cancel_premium()`, both SECURITY DEFINER. While payment is mocked, subscribing always succeeds, and repeating it changes nothing.
- **`app_has_premium()`** is true for a user with an active subscription, and for every moderator and admin.
  - Access depends on `status` only.
  - `current_period_end` is only shown as the renewal date.
- **`lesson_open(revision)`** and **`path_open(revision)`** are true when the item is free, the actor owns it, or the actor has premium. Services call them before every locked action.
- Migration 0071 also made premium, once, every lesson at position 3 or later of a curated path, except lessons made by parents.

| A free parent on premium content | Can | Can't |
|---|---|---|
| Premium lesson | See the card, details, page 1 preview and ratings; save it to the library | Page 2, PDF, parent guide, page images, answers; add it to the plan or their own path |
| Audio (any lesson) | | Play it (Premium only) |
| Premium path | Open it and its free lessons | Save it; add it to the plan |

## 2.8 Operational tables

| Table | Purpose |
|---|---|
| `auth_email_outbox` | Encrypted queue of account emails (see [1.6](01-system-architecture.md#16-accounts-and-email)) |
| `auth_rate_limit` | Request counters for sign-in, AI requests, renders and similar |
| `media_deletion` | Durable queue of storage objects to delete |
| `funnel_daily` | Anonymous daily counts of beta funnel events |
| `entrello_migration` | Applied migrations and their checksums |
| `legacy_page_archive`, `legacy_archive_asset` | Pages kept from the older structured-page format |

## 2.9 Conventions

- **Ids** are `uuid` (`gen_random_uuid()`), except `subject.id` (a slug) and Better Auth ids (text).
- **Lists** that belong to one version, such as tags, objectives, answers and prerequisites, are `jsonb` columns, not join tables.
- **Optimistic locking** uses `edit_version` on revisions. Clients send the version they loaded.
- **Times** are `timestamptz`, except `assigned_lesson.scheduled_for`, which is the family's wall-clock time.
- **Change a table only with a new migration.** Write the next number (highest + 1), grant the content role what it needs, and add RLS policies for any new table.
