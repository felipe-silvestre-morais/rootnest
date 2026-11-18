# Premium access — design

Date: 2026-11-18 · Status: draft for owner approval

## Intent

Entrello is moving from "everything free" to **free plus Premium**. Some lessons and paths stay free for everyone. A paid Premium plan opens everything, including read-aloud audio. Payment is **mocked** for now: subscribing always succeeds. Real billing (Stripe, roadmap Spec 25) plugs in later without changing how access works.

The owner decided this gating, which changes the roadmap's earlier idea that Premium would centre on AI creation. The roadmap and the scope doc should be updated to match.

## Goals

- Every lesson and every learning path is **free** or **premium**. The admin chooses this when creating or editing it, and the default is free.
- Lessons made by parents (`lesson.contributed = true`) are **always free**. Paths made by parents are always free too.
- Free parents (and signed-out visitors) can use free content fully. Premium parents can use everything.
- **Audio is Premium-only on every lesson**, free lessons included.
- A pricing page with three plans (Free, Premium, and Creator, which is display-only), plus a mock subscribe and cancel flow.
- A one-off change to existing data: in every existing **curated** path, the lessons at position 3 or later become premium.
- Parents can no longer copy anything: "Adapt path" and parent "Duplicate lesson" are removed.
- Wording that says "Entrello is free" is replaced with "free lessons plus Premium".

## Non-goals

- Real payments, invoices, VAT, refunds, Stripe and the customer portal (Spec 25).
- The Creator plan's AI credits, or parent-facing AI creation. Creator is a card on the pricing page only.
- Changing the admin Duplicate buttons. Admins keep them.
- A rule that makes path position decide premium in future. Position is used once, in the migration, and never again.

## Anti-goals (failure even if it "works")

- Premium content leaking through a route the UI hides but the server still serves (downloads, preview page 2+, the read-aloud MP3, answers in the HTML).
- Losing or resetting the owner's local data. Every change is a forward migration, with no reseed.
- A browser pop-up (`window.confirm` or `alert`). Cancel uses `confirmAction`.
- Locking admins or moderators out of review because they have no subscription.

## Access rules

"Premium access" means the user has an active subscription, **or** their role is `moderator` or `admin`.

| Content | Free parent / signed out | Premium |
|---|---|---|
| Free lesson | Everything except audio | Everything |
| Premium lesson | Card, title, description, details, page 1 preview, ratings, save to library | Everything |
| Premium lesson: locked | Pages 2+ preview, download/print (PDF), answers, audio, add to plan, add to their own path | — |
| Audio (any lesson) | Locked, with a "Listen with Premium" prompt | Plays |
| Free path | Everything; its premium lessons stay locked one by one | Everything |
| Premium path | Path page, and its free lessons one by one | Everything |
| Premium path: locked | Save path, add path to plan | — |

- A **locked action** shows a "Go Premium" call to action linking to `/pricing`. For a signed-out visitor it goes through sign-up or sign-in first, then back to `/pricing`.
- The **server enforces** every locked action, and the API returns a 403 with a clear message. The UI only reflects that.
- **Things a free parent already has.** Plan entries and library saves for content that is now premium stay where they are, shown with a lock. Nothing is deleted. A free path in the plan that expands into premium lessons shows those lessons locked.
- **Parent paths.** A free parent cannot add a premium lesson to their own path. If they already have one in it, it stays but shows locked.
- **Search data.** Structured data on lesson and path pages sets `isAccessibleForFree` from the flag. It is `true` today for everything.

## Data

Migration `0071_premium_access.sql`:

- `lesson.premium boolean NOT NULL DEFAULT false` and `learning_path.premium boolean NOT NULL DEFAULT false`, on the identity rows, since there is one version each.
  - A CHECK constraint: `NOT (contributed AND premium)` on `lesson`.
- `subscription`: one row per subscription.
  - Columns: `id`, `user_id → auth_user ON DELETE CASCADE`, `plan text CHECK (plan='premium')`, `billing_interval text CHECK IN ('month','year')`, `status text CHECK IN ('active','canceled')`, `provider text DEFAULT 'mock'`, `provider_ref text NULL`, `started_at`, `current_period_end`, `canceled_at NULL`.
  - Partial unique index: at most one `active` row per user.
- `subscription_event`: an append-only log. Columns: `id`, `subscription_id`, `user_id`, `kind` (`subscribed` | `canceled`), `at`, and a `detail jsonb` holding the price and currency at that moment. Real billing later adds webhook event ids here.
- RLS and grants follow the existing patterns. A parent reads only their own rows. The runtime role writes only through the service functions.
- **Data change (same migration).** Set `lesson.premium = true` for every lesson that appears at `path_item.position >= 3` (positions start at 1) in the current revision of any `learning_path` with `kind = 'curated'`, excluding `contributed` lessons. Paths are picked by `kind`, not by the owner's role, so moderator-owned paths and paths whose owner was deleted are included. Parent-made paths (`kind = 'parent'`) are ignored: a parent's ordering must not lock curated lessons. Existing paths stay **free**: free parents can still open them, and see lessons 1–2 open and later ones locked. "Any path" is the rule. Checked against local data on 2026-11-18: no lesson sits at position ≤2 in one curated path and ≥3 in another, so "any" and "every" give the same result. It flips **23 lessons across 10 curated paths**.
- **Parent paths can't be premium:** a CHECK on `learning_path`, `NOT (kind = 'parent' AND premium)`. No trigger is needed.
- `account export` includes the parent's subscription rows. `account delete` cascades them.
- `docs/architecture/02-data-model.md` gets a "Subscriptions and access" section.

## Server

- `src/server/access/` holds `hasPremium(client, userId)`, `canUseLesson(client, user, lessonId, action)` and `canUsePath(...)`. Each check is one indexed query.
- Checks are added to:
  - `api/lessons/[id]/download` (PDF and print)
  - `api/lessons/[id]/preview` (any page above 1 on a premium lesson)
  - `api/lessons/[id]/read-aloud` (always premium)
  - `api/plan` (adding a premium lesson or path)
  - `api/my-paths` and `api/my-paths/[id]` (adding a premium lesson)
  - `api/library` (saving a premium *path*)
  - anywhere lesson page images or answers are served outside these routes; the builder audits `api/media/*` and the plan pages.
- **Answers** are left out of the server-rendered lesson page when the viewer lacks access. Hiding them with CSS doesn't count.
- **Subscription service** (`src/server/subscriptions/`):
  - `subscribe(user, interval)` creates an active row, with a period end of +1 month or +1 year, and logs `subscribed`.
  - `cancel(user)` sets the row to `canceled`, which ends access at once, and logs `canceled`.
  - Both are idempotent, and both run in one transaction.
  - **Access follows `status = 'active'` only**, not `current_period_end`. This is the builder's call. It matches how Stripe works later: webhooks change the status, and renewals move the period end forward. With the mock there is no renewal, so `current_period_end` is shown as the "next renewal" date and treated as renewing automatically. After a cancel, `subscribe` creates a new active row.
- **Locked plan entries** (builder's call). A free parent can still move, reschedule, mark done or remove a plan entry for premium content, since that's their own record. Only opening the content (pages 2+, PDF, answers, audio) is locked. The plan and progress routes need no new guard beyond the "add" guard.
- **Analytics** events: `pricing_view`, `subscribe`, `cancel`, `premium_prompt` (with a dimension for where it was shown). No personal data.
- **Copying removed.** Remove `adaptPath` from `api/my-paths` and `src/server/paths/parent.ts`, remove the `duplicate` action from `api/my-lessons/[id]`, delete `AdaptButton` and its uses, and remove `adapted_from_*` display if it then has no use. Existing adapted paths stay as ordinary parent paths. The admin `duplicateLesson` and `duplicatePath` stay, admin-only.

## Admin

- **Lesson Studio:** a "Free / Premium" choice in the lesson basics, on new and edit, for manual, upload and AI-made lessons alike. It defaults to Free. Saving it is logged in `lesson_change`. It's hidden or disabled for parent contributions, with the line "Lessons made by parents are always free."
- **Admin path editor:** the same choice for the path, logged in `path_change`. The lesson list in the editor shows each lesson's badge, so the admin can see the mix.
- **Admin lessons and paths lists:** a Premium badge, and a filter by access.
- The **AI pilot** and planned lessons default to Free. The admin changes it afterwards.

## Parent UI

- **Badge:** a small "Premium" label, on lesson cards, path cards, lesson and path detail headers, the plan, the library and search results. It isn't shown to admins in the admin lists, where it's a column instead.
- **Locked actions** (download, print, audio, answers, add to plan) are swapped for a single "Go Premium" panel on the lesson page: one clear sentence, the price, and a button. Pages 2+ in the viewer show a blurred placeholder with the same prompt.
- **Header:** a "Pricing" link for free and signed-out users. Premium users see a small "Premium" marker in the account menu instead.
- **`/pricing`:** three cards.
  - **Free:** €0. Every free lesson, page previews, My Plan, the library, and making and sharing your own lessons and paths.
  - **Premium:** **€6.99 a month or €59 a year** (about 30% off), with a monthly/yearly toggle. Every lesson and path, downloads and printing, answers, and read-aloud audio. Button: "Go Premium". If the user is already premium, it shows "Your plan".
  - **Creator:** **€19.99 a month**, with a "Coming soon" label. Everything in Premium, plus **15 AI lesson credits each month** to create lessons and paths with AI. No button except a disabled "Coming soon".
  - A short FAQ: cancel anytime; what happens to saved premium lessons after cancelling; and "Payments are not live yet" while the mock is active.
- **Mock checkout:** "Go Premium" leads to `/pricing/checkout?interval=month|year`, a summary page showing the plan, the price, and "Test mode: no payment is taken". Its "Confirm" button subscribes, then goes to `/account?subscribed=1`, which shows a success notice.
- **Account page:** a "Plan" section with the current plan, the interval, the renewal date and a "Cancel Premium" button. That button opens `confirmAction` (danger) and then shows a notice on the page.

## Wording changes (show the owner before applying)

- **Blog post "Welcome to Entrello! Let the discovering begin 🎉"** (in the database, not the repo). The summary currently starts "Free, printable, hands-on lessons…" and the body says "a home for **free, printable, hands-on lessons**".
  - Proposed summary: "Printable, hands-on lessons for children aged 3 to 13 to do together with a parent, many of them free."
  - Proposed body: "a home for **printable, hands-on lessons** — many free, with even more in Premium — for curious minds aged **3 to 13**…"
  - This is applied by an admin edit in the blog editor, or by a targeted `UPDATE` in the migration if the owner prefers.
- **Lesson and path pages:** `isAccessibleForFree` follows the flag.
- **`copyright` page:** "free of charge" refers to the licence to use lessons, not to price. Change it to "at no extra charge". The owner should confirm this.
- **Contribution terms and the reject dialog:** remove "duplicate it as a new lesson". Replace it with "make a new lesson and submit that".
- **Roadmap and Spec 01:** update the free/premium boundary to match this design, and record that pricing is provisional and in euro.

## Approaches considered

- **Subscription record (chosen).** A separate `subscription` table plus an event log. Stripe webhooks later write into the same rows, and access checks don't change.
- **Plan field on `app_profile`.** Quicker, but it has no room for status, periods or history, so it would be rebuilt for billing. Rejected.
- **Premium flag on the revision instead of the identity.** Rejected: there is one version per lesson and path now, and access belongs to the thing itself.
- **Position-based rule in paths.** Rejected by the owner. Position is used once, in the migration.

## Verification

- Unit tests for the access rules: every role and plan against free and premium lessons and paths, and every action.
- Integration tests against the test database:
  - the migration (correct lessons flipped, contributed lessons untouched, parent paths ignored)
  - each guarded route returning 403 for free and 200 for premium
  - subscribe and cancel being idempotent
  - the constraint rejecting a premium contributed lesson
  - a parent no longer being able to adapt a path or duplicate a lesson
- Playwright: free parent sees badges and "Go Premium", subscribes via the mock, can download and listen, cancels, and is locked again.
- Run `npm run check` and the integration suite.

## Owner decisions recorded

- Gating by a per-item flag chosen by the admin; the default is free. No path-position rule.
- Contributed (parent) lessons are always free.
- Audio is Premium-only on all lessons.
- Free users can see a premium lesson's card, details and page 1. Everything else is locked.
- Premium is €6.99 a month or €59 a year, in euro, and provisional.
- Creator is display-only, at €19.99 a month for 15 credits. *These figures are the builder's proposal and the owner can change them.*
- The subscription is kept as a separate record (option A).
- Parents cannot copy paths or lessons.

## Left to the builder

- The exact component layout and styling, following the existing design system (`src/app/design-system`).
- Applying the wording changes is a step that waits for the owner's OK. It doesn't block the rest.
- Where "Premium" appears in the header menu.
