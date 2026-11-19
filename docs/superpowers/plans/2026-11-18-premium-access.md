# Premium Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add free and premium content, a mocked Premium subscription, a three-plan pricing page, and remove copying for parents.

**Architecture:** A `premium` flag on `lesson` and `learning_path` (the identity rows) plus a `subscription` table and an event log. One SQL function, `app_has_premium()`, works alongside `app_can_review()` and answers whether the current actor is premium (an active subscription, or a moderator or admin). Services enforce access inside `withContentActor`, so every route and page inherits it. The UI only reflects the flags and shows "Go Premium".

**Tech Stack:** Next.js (repo version — read `node_modules/next/dist/docs/` before touching routes or pages), PostgreSQL with RLS, SQL migrations in `migrations/`, Vitest unit and integration tests, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-18-premium-access-design.md`

## Global Constraints

- **Never reset or reseed the local database.** All schema and data changes are forward migrations. The local DB holds the owner's real lessons.
- **No `window.confirm`, `alert` or `prompt`.** Use `confirmAction({title,message,confirmLabel,danger})` from `src/components/ui/confirm.tsx`. Results go in on-page `role="status"` text.
- **Prices:** Premium is €6.99 a month or €59 a year. Creator is €19.99 a month with 15 AI lesson credits each month, shown as "Coming soon" with no working button. Currency is EUR.
- **Default access is free.** Contributed lessons (`lesson.contributed`) and parent paths (`learning_path.kind='parent'`) can never be premium.
- **Premium access** means `subscription.status='active'` or a role of `moderator` or `admin`. `current_period_end` is display-only.
- **Audio is Premium-only on every lesson.**
- **What a free user can see on a premium lesson:** the card, title, description, details, the page 1 preview, ratings, and saving it to the library. **Locked for them:** page 2 preview or view, the PDF, the guide, page images, answers, audio, adding it to the plan, and adding it to their own path.
- **What a free user can see on a premium path:** the path page and its free lessons. **Locked for them:** saving the path and adding the path to the plan.
- **Error copy for a locked action** (403): `This is a Premium lesson. Go Premium to use it.` For a path: `This is a Premium path. Go Premium to use it.` For audio: `Read-aloud is part of Premium.`
- Every new analytics event must be declared in `src/server/analytics/events.ts`, with no personal data.
- Admins keep `duplicateLesson` and `duplicatePath`. Only the parent-facing copying is removed.

## Review Focus

1. **An old revision id of a premium lesson.** The routes take revision ids. A non-current or older revision must lock too, because the flag is read from `lesson` through `lesson_revision.lesson_id`. Test: Task 3, `locks an older revision of a premium lesson`.
2. **A shared or browser cache serving page 2 or the PDF to a free user** after a premium user fetched it. The response for a premium lesson must be `Cache-Control: private, no-store`, never `sheetCache(...,published)`. Test: Task 3, `premium previews are not publicly cacheable`.
3. **A double-clicked Subscribe or two tabs.** This must never leave two active rows, and the second call returns the same subscription. Test: Task 2, `subscribe twice keeps one active subscription`.
4. **Explore or landing caches still showing the old badge** after an admin changes the flag. Saving the flag calls `clearExploreCache()`. Test: Task 4, `changing premium clears explore cache` (spy on `clearExploreCache`).
5. **A free parent re-saving their own path that already holds a now-premium lesson.** Saving must succeed. Only *newly added* premium lessons are rejected. Test: Task 3, `free parent can re-save a path that already holds a premium lesson`.

---

### Task 1: Migration — flags, subscriptions, access function, data change

**Files:**
- Create: `migrations/0071_premium_access.sql`
- Modify: `src/server/db/schema.ts` (mirror the new columns and tables)
- Modify: `docs/architecture/02-data-model.md` (new section "2.8 Subscriptions and access", plus `premium` in the lesson and path ER blocks)
- Test: `tests/integration/premium.test.ts` (new; same setup style as `tests/integration/paths-library.test.ts`)

**Interfaces:**
- Produces, in SQL:
  - `lesson.premium boolean NOT NULL DEFAULT false` with `CHECK (NOT (contributed AND premium))`
  - `learning_path.premium boolean NOT NULL DEFAULT false` with `CHECK (NOT (kind='parent' AND premium))`
  - `subscription(id uuid PK, user_id text → auth_user ON DELETE CASCADE, plan text CHECK(plan='premium'), billing_interval text CHECK IN('month','year'), status text CHECK IN('active','canceled'), provider text NOT NULL DEFAULT 'mock', provider_ref text, started_at timestamptz NOT NULL DEFAULT now(), current_period_end timestamptz NOT NULL, canceled_at timestamptz)`, with the unique partial index `subscription_one_active ON subscription(user_id) WHERE status='active'`
  - `subscription_event(id uuid PK, subscription_id uuid → subscription ON DELETE CASCADE, user_id text → auth_user ON DELETE CASCADE, kind text CHECK IN('subscribed','canceled'), at timestamptz DEFAULT now(), detail jsonb NOT NULL DEFAULT '{}')`
  - `app_has_premium() RETURNS boolean`, defined as STABLE SECURITY DEFINER: `app_can_review() OR EXISTS(active subscription for app_actor())`
  - `lesson_open(revision uuid) RETURNS boolean`: true when the lesson is not premium, `app_has_premium()`, or `owns_lesson(lesson_id)`
  - `path_open(revision uuid) RETURNS boolean`: the same idea for paths
  - RLS: a parent can SELECT only their own `subscription` and `subscription_event` rows. Writes go only through `subscribe_premium(interval text)` and `cancel_premium()`, both SECURITY DEFINER. Those functions are defined here, and Task 2 calls them.
- Grants follow the `entrello_content` pattern in `migrations/0070_read_aloud_requests.sql`.

- [ ] **Step 1: Write the failing tests** in `tests/integration/premium.test.ts`:
  - `rejects a premium contributed lesson`: `UPDATE lesson SET contributed=true,premium=true` rejects with a check violation.
  - `rejects a premium parent path`: same for `kind='parent'`.
  - `app_has_premium is false for a parent, true for admin and moderator, true after subscribe_premium('month')`.
  - `one active subscription per user`: two raw INSERTs with `status='active'` for the same user. The second rejects.
- [ ] **Step 2: Run** `npm run test:integration -- premium`. Expected: FAIL (column does not exist).
- [ ] **Step 3: Write the migration.** The data change, after the columns exist:

```sql
-- Owner decision (18 Nov 2026): lessons at position 3+ of any curated path become premium, once.
UPDATE lesson l SET premium=true
WHERE NOT l.contributed AND l.id IN (
  SELECT pi.lesson_id FROM path_item pi
  JOIN (SELECT DISTINCT ON (pr.path_id) pr.id FROM path_revision pr JOIN learning_path p ON p.id=pr.path_id
        WHERE p.kind='curated' ORDER BY pr.path_id, pr.revision_number DESC) cur ON cur.id=pi.path_revision_id
  WHERE pi.position>=3);
```

  - `subscribe_premium(interval)` returns the existing active row if one exists. Otherwise it inserts one with `current_period_end = now() + '1 month'` or `'1 year'`, and logs `subscribed` with `detail = {"price":6.99|59,"currency":"EUR","interval":…}`.
  - `cancel_premium()` sets the active row to `canceled` with `canceled_at=now()` and logs `canceled`. With no active row it does nothing.
- [ ] **Step 4: Run** `npm run db:migrate`, then `npm run test:integration -- premium`. Expected: PASS.
- [ ] **Step 5: Verify the local data change (read only).** Run `SELECT count(*) FROM lesson WHERE premium`. Expected: `23`.
- [ ] **Step 6: Commit** with the message `Add premium flags, subscriptions and access check`.

### Task 2: Plans config, subscription service and API

**Files:**
- Create: `src/config/plans.ts`
- Create: `src/server/subscriptions/service.ts`
- Create: `src/app/api/subscription/route.ts`
- Modify: `src/server/analytics/events.ts`, adding `subscribe: {interval}`, `cancel: {}`, `pricing_view: {}` and `premium_prompt: {where: 'lesson'|'audio'|'path'|'plan'|'my-path'}`
- Modify: `src/app/api/account/export/route.ts` (include `subscription` and `subscription_event` rows)
- Test: `tests/unit/plans.test.ts` (extend it if the name clashes, otherwise create `tests/unit/pricing.test.ts`) and `tests/integration/premium.test.ts`

**Interfaces:**
- Consumes the SQL functions from Task 1.
- Produces:
  - `plans` in `src/config/plans.ts`: `{free:{price:0}, premium:{month:6.99, year:59, currency:'EUR'}, creator:{month:19.99, credits:15, available:false}}`, plus `formatPrice(amount:number):string`, which returns e.g. `€6.99`, `€59` (with `Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'})`, dropping `.00`).
  - `type Subscription={id:string;interval:'month'|'year';status:'active'|'canceled';startedAt:string;renewsAt:string}`
  - `currentSubscription(pool:Pool,actor:string):Promise<Subscription|null>`
  - `subscribe(pool:Pool,actor:string,interval:'month'|'year'):Promise<Subscription>`
  - `cancelSubscription(pool:Pool,actor:string):Promise<{canceled:boolean}>`
  - `viewerAccess(pool:Pool,actor:string|null):Promise<{premium:boolean;signedIn:boolean}>` (null actor → `{premium:false,signedIn:false}`)
  - The route `/api/subscription`: GET → `Subscription|null`. POST `{action:'subscribe',interval}` → 201. POST `{action:'cancel'}` → 200. It uses `memberRequest(request,true)` and is rate-limited at 20 per hour per user through `consumeLimit`.

- [ ] **Step 1: Write the failing tests.**
  - Unit: `formatPrice(6.99)==='€6.99'` and `formatPrice(59)==='€59'`.
  - Integration:
    - `subscribe twice keeps one active subscription`: two parallel `subscribe(pool,alice,'month')` calls → same `id`, and `count(*) WHERE status='active'` is 1.
    - `cancel then subscribe makes a new active row`
    - `viewerAccess(pool,null)` gives `{premium:false,signedIn:false}`
    - `renewsAt is about one year ahead for year`
- [ ] **Step 2: Run** `npm test -- pricing` and `npm run test:integration -- premium`. Expected: FAIL.
- [ ] **Step 3: Implement the config, the service (thin calls to the SQL functions inside `withContentActor`) and the route.** Track `subscribe` and `cancel` in the route.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `Add mock Premium subscription service and API`.

### Task 3: Enforce access in services

**Files:**
- Create: `src/server/access/premium.ts`
- Modify: `src/server/render/service.ts` (`renderLesson`, `renderLessonFile`)
- Modify: `src/app/api/lessons/[id]/preview/route.ts` (cache headers)
- Modify: `src/server/voice/service.ts` (`readAloudAudio`)
- Modify: `src/server/plans/service.ts` (`addToPlan`)
- Modify: `src/server/paths/parent.ts` (`createParentPath`, `saveParentPath`)
- Modify: `src/server/library/service.ts` (`saveResource`, path kind only)
- Test: `tests/integration/premium.test.ts`

**Interfaces:**
- Produces, in `src/server/access/premium.ts`:
  - `class PremiumError extends ContentError` (status 403, plus `readonly premium=true`, so the UI can tell it apart)
  - `assertLessonOpen(client:PoolClient,revisionId:string):Promise<void>`, which uses `lesson_open($1)`
  - `assertPathOpen(client:PoolClient,revisionId:string):Promise<void>`
  - `assertPremium(client:PoolClient,message:string):Promise<void>`, which uses `app_has_premium()`
  - `lessonIsPremium(client:PoolClient,revisionId:string):Promise<boolean>`
- Rules per call:
  - **Render:** kinds `card-1`, `preview-1` and `page-1` with `intent=view` are always allowed. Every other kind, including PDF, guide, `preview-2`, `page-1` and `page-2` downloads, calls `assertLessonOpen`. `renderLessonFile` returns an extra `premium:boolean`.
  - **The preview route** sends `Cache-Control: private, no-store` when `render.premium` is true. Otherwise it uses `sheetCache` as today.
  - **The download route** must tell page 1 viewing (`intent=view`) apart from a page 1 download. Pass the intent into `renderLesson` as an extra `view:boolean` argument.
  - **`readAloudAudio`** calls `assertPremium(client,'Read-aloud is part of Premium.')` before reading the row. The lesson's owner also passes, since `app_has_premium` already covers reviewers.
  - **`addToPlan`:** for a lesson it calls `assertLessonOpen`. For a path it calls `assertPathOpen`. The path's premium lessons are still added to the plan and shown locked.
  - **`createParentPath` and `saveParentPath`:** call `assertLessonOpen` only for revision ids that are not already in the saved revision.
  - **`saveResource`:** for kind `'path'`, call `assertPathOpen`. Lessons are always saveable.

- [ ] **Step 1: Write the failing tests.** Use a free parent `alice`, a premium parent `bob` (who calls `subscribe`), one premium approved lesson, one free lesson and one premium path:
  - `free parent cannot download, print or view page 2 of a premium lesson`: `renderLesson` with `pdf`, `guide` and `page-2` rejects with `{status:403}`.
  - `free parent can see page 1 preview and card of a premium lesson`
  - `premium parent can download a premium lesson`
  - `locks an older revision of a premium lesson`
  - `premium previews are not publicly cacheable`: call the route handler `GET` from `src/app/api/lessons/[id]/preview/route.ts` with `page=1` on a premium lesson and assert `Cache-Control` contains `no-store`.
  - `audio is premium-only even on a free lesson`
  - `free parent cannot add a premium lesson or path to the plan`, but can add the free path containing premium lessons
  - `free parent cannot add a premium lesson to their own path`
  - `free parent can re-save a path that already holds a premium lesson`: put the lesson in while it is free, flip it with the owner pool, re-save the path unchanged, and it resolves.
  - `free parent cannot save a premium path, can save a premium lesson`
- [ ] **Step 2: Run** `npm run test:integration -- premium`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement the module and the calls listed above.**
- [ ] **Step 4: Run** `npm run test:integration` (the whole suite, since existing render, read-aloud and plan tests must still pass). Where existing tests use a parent to play read-aloud audio, give that parent a subscription in their setup. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Lock premium lessons, paths and audio on the server`.

### Task 4: Admin sets free or premium

**Files:**
- Modify: `src/features/authoring/document.ts` (`LessonDocument` gets `premium?:boolean`; `validateLesson` accepts the key and requires a boolean)
- Modify: `src/features/paths/document.ts` (`PathDocument` gets `premium?:boolean`; `validatePath` the same)
- Modify: `src/server/authoring/service.ts` (`createLesson`, `saveLesson`, `readLesson`, `duplicateLesson`)
- Modify: `src/server/paths/service.ts` (`createPath`, `savePath`, `getAdminPath`, `duplicatePath`)
- Modify: `src/components/studio/lesson-basics.tsx`, `src/components/paths/path-editor.tsx`, `src/app/admin/lessons/page.tsx` and `src/app/admin/paths/page.tsx`
- Test: `tests/integration/authoring.test.ts`, `tests/integration/paths-library.test.ts` and `tests/unit/authoring.test.ts`

**Interfaces:**
- Consumes `lesson.premium` and `learning_path.premium` from Task 1.
- Behaviour:
  - Saving writes the identity row. A change adds `'premium'` to the `lesson_change` or `path_change` fields, and calls `clearExploreCache()` from `src/server/catalogue/explore-cache.ts`.
  - For a contributed lesson or a parent path, if a non-admin sends `premium:true`, throw `ContentError('Lessons made by parents are always free.')`. An admin editing a contributed lesson gets the same error.
  - `readLesson` and `getAdminPath` return `premium`.
  - Duplicates copy the flag.
  - AI and planned lessons are created with the default `false`.
- UI: a two-option radio, "Free" or "Premium", labelled "Who can use this lesson?", with the help text "Premium lessons are for subscribers. Free lessons are for everyone." On contributed lessons it is disabled and shows "Lessons made by parents are always free." The path editor gets the same control. Its lesson list shows a `PremiumBadge` (Task 5) per lesson. The admin lists get an "Access" column and an `access=free|premium` filter.

- [ ] **Step 1: Write the failing tests.**
  - `validateLesson` rejects `premium:'yes'` and accepts `true`.
  - `admin saves premium and it is logged in lesson_change`
  - `contributed lesson cannot be made premium`
  - `admin path premium round-trips`
  - `changing premium clears explore cache` (use `vi.mock` on `clearExploreCache`, or the integration test's spy)
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the services and UI.**
- [ ] **Step 4: Run** `npm test` and `npm run test:integration -- authoring paths-library`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Let admins mark lessons and paths as premium`.

### Task 5: Parent UI — badges, locks, structured data

**Files:**
- Create: `src/components/premium/premium-badge.tsx` (`PremiumBadge({size?:'sm'|'md'})`, showing a Crown icon from lucide plus "Premium")
- Create: `src/components/premium/go-premium.tsx` (`GoPremium({where, signedIn, compact?})`, which links to `/pricing`, or to `/sign-up?next=/pricing` when signed out, and fires `premium_prompt` through the existing client analytics path if one exists; otherwise there's no client event)
- Modify: `src/server/catalogue/service.ts` (add `l.premium` to `CARD`, `cardFrom`, `publishedLesson`), `src/server/paths/service.ts` (`PathView.premium`, and `premium` on `PathItem`)
- Modify: `src/components/lesson-card.tsx`, `src/components/paths/path-card.tsx`, `src/components/catalogue/lesson-detail.tsx`, `src/components/catalogue/page-viewer.tsx`, `src/components/paths/path-detail.tsx`, and the plan and library list components (`src/components/plans/plan-board.tsx`, `src/components/library/library-list.tsx`), with a lock on premium items for free viewers
- Modify: `src/app/lessons/[slug]/page.tsx` and `src/app/paths/[slug]/page.tsx` (`viewerAccess`, then pass `locked` and `signedIn` down; `isAccessibleForFree: !premium`)
- Test: `tests/e2e/premium.spec.ts` (created in Task 8), plus `tests/integration/catalogue.test.ts` for the new field

**Interfaces:**
- Consumes `viewerAccess` (Task 2) and `PathView.premium` and `PathItem.premium`.
- `LessonDetail` gets the props `locked:boolean`, `audioLocked:boolean` and `signedIn:boolean`.
- Rules:
  - When `locked`, the page passes `lesson.answers=[]` before rendering (answers never reach the HTML). In place of print, download and add-to-plan it shows one `GoPremium where="lesson"` panel: "This is a Premium lesson. Go Premium for €6.99 a month to print it, see the answers and listen."
  - `PageViewer` shows page 1 only, plus a blurred placeholder card for the other pages with `GoPremium compact`.
  - When `audioLocked` and the lesson has audio, show the listen section with a disabled play button and `GoPremium where="audio"`, with the text "Read-aloud is part of Premium."
  - Path detail: when the path is locked, replace save and add-to-plan with `GoPremium where="path"`. Lesson rows show `PremiumBadge` for premium lessons.
  - Free viewers see the badge on cards. Premium viewers see it too (it marks what the plan includes).

- [ ] **Step 1: Write the failing integration test** `publishedLesson returns premium`, and `PathView items carry premium`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement the data fields, components and page wiring.**
- [ ] **Step 4: Run** `npm run typecheck`, `npm run test:integration -- catalogue paths-library`, and check by eye in the preview (`entrello-dev`) as a signed-out visitor on a premium lesson: page 1 only, no answers in the page source (`get_page_text` has no answer text), and the Go Premium panel is visible.
- [ ] **Step 5: Commit** with the message `Show Premium badges and lock premium content for free parents`.

### Task 6: Pricing, mock checkout, account plan, header

**Files:**
- Create: `src/app/pricing/page.tsx`, `src/app/pricing/checkout/page.tsx` and `src/components/premium/pricing-plans.tsx` (client component, for the month/year toggle), plus `src/components/premium/checkout-confirm.tsx` and `src/components/premium/plan-section.tsx`
- Modify: `src/app/account/page.tsx` (render `PlanSection`; show the notice "Welcome to Premium. Everything is open." when `?subscribed=1`), `src/components/site-header.tsx` (a "Pricing" link for free and signed-out viewers, and a "Premium" marker in the account menu for premium ones), `src/app/sitemap.ts` (add `/pricing`), and `src/app/sign-up/page.tsx` and `src/app/sign-in/page.tsx`, so they honour `next=/pricing` if they don't already (check first; allow only same-site paths)
- Test: `tests/e2e/premium.spec.ts` (Task 8)

**Interfaces:**
- Consumes `plans` and `formatPrice` (Task 2), `/api/subscription` (Task 2), and `PremiumBadge` (Task 5).
- Copy:
  - **Free (€0):** "Every free lesson and path", "Page previews", "My Plan and your library", "Make and share your own lessons and paths".
  - **Premium:** €6.99/month or €59/year, with the note "Save about 30%". Includes "Every lesson and path", "Print and download everything", "Answers and discussion notes", "Read-aloud audio". The button is "Go Premium", or "Your plan" when already active.
  - **Creator (€19.99/month):** the label "Coming soon". Includes "Everything in Premium" and "15 AI lesson credits a month to create lessons and paths with AI". The button is disabled and reads "Coming soon".
  - **FAQ:** "Can I cancel?" → "Yes, at any time from your account." "What happens to my saved Premium lessons if I cancel?" → "They stay in your library and plan, locked until you subscribe again." "Is payment live?" → "Not yet. While we finish billing, subscribing is free and for testing."
- `/pricing/checkout?interval=month|year`:
  - Signed-out visitors are redirected to `/sign-in?next=/pricing/checkout?interval=…`.
  - Otherwise show the plan and price with the note "Test mode: no payment is taken." and a "Confirm" button. It POSTs a subscribe, then `router.push('/account?subscribed=1')`. An already-premium user is redirected to `/account`.
  - Track `pricing_view` on the pricing page, on the server.
- `PlanSection`:
  - Free: "Free plan", with a link to `/pricing`.
  - Premium: "Premium · monthly/yearly · renews on {date}" and a "Cancel Premium" button. That button calls `confirmAction({title:'Cancel Premium?',message:'Premium lessons and audio lock straight away. Your saved lessons and plan stay.',confirmLabel:'Cancel Premium',danger:true})`, POSTs a cancel, then shows the `role="status"` text "Premium cancelled. You're on the free plan."
  - Admins and moderators see the line "Your role already opens everything."

- [ ] **Step 1: Implement the pages and components.** These are UI only, so they're covered by e2e in Task 8. Read the Next docs on `searchParams` and `redirect` for this version first.
- [ ] **Step 2: Run** `npm run typecheck` and `npm run lint`. Expected: clean.
- [ ] **Step 3: Check in the preview.** Open `/pricing` at desktop and mobile (375px) widths: three cards, the toggle switches the price, and Creator is disabled.
- [ ] **Step 4: Commit** with the message `Add pricing page, mock checkout and plan on the account page`.

### Task 7: Remove parent copying; wording and docs

**Files:**
- Modify: `src/app/api/my-paths/route.ts` (delete the `fromRevisionId` branch; the `path_create` event's `from` becomes `'new'` only, so update `events.ts`), `src/server/paths/parent.ts` (delete `adaptPath`)
- Delete: `src/components/paths/adapt-button.tsx`, and remove its uses (grep for `AdaptButton`)
- Modify: `src/app/api/my-lessons/[id]/route.ts` (delete the `duplicate` branch), plus the my-lessons UI that offers Duplicate (grep `action:'duplicate'` and `duplicated=1` under `src/components/studio` and `src/app/my-lessons`)
- Modify: `src/server/authoring/service.ts`: `duplicateLesson` must now throw 403 for non-admins (add `assertAdmin`)
- Modify: `src/app/contribution-terms/page.tsx` ("duplicate it as a new lesson and submit that" → "make a new lesson and submit that"), and `src/components/editorial/review-panel.tsx` ("The author can duplicate it as a new lesson." → "The author can make a new lesson instead.")
- Modify: `docs/superpowers/specs/2026-10-28-entrello-product-roadmap.md` and `docs/specs/01-product-scope.md` (the free/premium boundary as in the spec; prices provisional, in EUR), plus `docs/operations/paths-and-library.md` (remove Adapt)
- Test: `tests/integration/paths-library.test.ts` and `tests/integration/contributions.test.ts`, removing or rewriting the adapt and duplicate tests; `tests/e2e/paths-library.spec.ts` and `tests/e2e/contributions.spec.ts` the same

- [ ] **Step 1: Write the failing tests.** `parent duplicateLesson rejects with 403`. `POST /api/my-paths with fromRevisionId is rejected` (status 400, from `createParentPath` validation, since `document` is missing).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Remove the code and UI, and update the wording and docs.** Existing adapted paths keep `adapted_from_*`. Leave the columns alone, and stop displaying "Adapted from" only if nothing else needs it.
- [ ] **Step 4: Run** `npm run check` and `npm run test:integration`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Stop parents copying paths and lessons`.

### Task 8: End-to-end journey, owner wording, final check

**Files:**
- Create: `tests/e2e/premium.spec.ts` (use the fixtures in `tests/e2e/catalogue-fixtures.ts`)
- Modify: `src/app/copyright/page.tsx` ("free of charge" → "at no extra charge"). **Only after the owner says yes.**
- The blog post "Welcome to Entrello! Let the discovering begin 🎉" lives in the local DB. **Ask the owner first.** Then apply the spec's wording through the admin blog editor in the preview, without a migration, unless the owner asks for one.

- [ ] **Step 1: Write the e2e test** `free parent upgrades and cancels`:
  - Sign up and open a premium lesson. Expect the text "This is a Premium lesson", no "Print lesson" button, and the page 2 placeholder.
  - Go to `/pricing`, choose Yearly, see €59, and click Go Premium. On the checkout page, Confirm.
  - Expect the account notice "Welcome to Premium". Reopen the lesson and expect "Print lesson" to be visible.
  - On the account page, Cancel Premium and confirm the styled dialog. Expect the status "Premium cancelled". Reopen the lesson and see the lock again.
- [ ] **Step 2: Run** `npm run test:e2e -- premium`. Expected: PASS.
- [ ] **Step 3: Ask the owner about the copyright and blog wording, then apply what they approve.**
- [ ] **Step 4: Run** `npm run check`, `npm run test:integration` and `npm run test:e2e`. Expected: all PASS.
- [ ] **Step 5: Commit** with the message `Add premium end-to-end test and update free wording`.
