# Entrello

A parent-led learning web app for children aged **3–13**. Parents find short, printable lessons, teach them at home, and follow learning paths at their own pace. Every lesson is reviewed by an editor before it is published.

> **Status:** private beta preparation. Specs 00–20 are implemented and hosting is deliberately undecided. See [Before launch](#before-launch).

## Screenshots

| Home | Explore lessons |
|---|---|
| ![Entrello home page with a search box and lesson and path tabs](docs/screenshots/home.png) | ![Explore showing Geography lesson cards made by Entrello and by parents](docs/screenshots/explore-lessons.png) |

| Lesson page | Related lessons and paths |
|---|---|
| ![A lesson page with its A4 sheet, share, save and plan buttons, and tags](docs/screenshots/lesson.png) | ![The learning path containing a lesson, and a You might also like row](docs/screenshots/lesson-related.png) |

| Learning paths | A learning path |
|---|---|
| ![Learning path cards with stacked lesson previews](docs/screenshots/paths.png) | ![A learning path with its goal and ordered lessons](docs/screenshots/path.png) |

<img src="docs/screenshots/lesson-mobile.png" alt="The lesson page on a phone" width="280">

## What it does

**For parents**

- Explore lessons by search, age (3–13), subject, time, activity type, difficulty, tag and maker.
- Open a lesson to read the teaching guidance and answers, zoom into its pages, and print or download watermarked A4 PDFs and page images.
- Share a lesson's link, see the paths that include it, and discover related lessons chosen by shared tags, topic, subject and age.
- Save lessons and paths to a private library, keeping the exact version saved.
- Build and share learning paths from saved or own lessons, and find paths by search, tag, age, subject or maker.
- Put lessons and paths on a private calendar, track progress, continue where they stopped, and review content updates.
- Contribute lessons for editorial review, with an optional public creator name.
- Rate, review and report lessons and paths, and suggest new subjects.

**For administrators and editors**

- An admin control centre, including a Lesson Studio for two-sided A4 image lessons.
- Editorial review, with one version per lesson that admins can edit in place, plus curated path publishing.
- Subject management with an illustration library, and a queue for parents' suggestions.
- Moderation, beta funnel and catalogue coverage tools.
- An optional admin-only AI pilot with budget limits.

## Tech stack

| Area | Choice |
|---|---|
| App | Next.js 16 (App Router, standalone output), React 19, TypeScript, Tailwind CSS 4 |
| Data | PostgreSQL with hand-written, checksummed migrations and row-level security |
| Accounts | Better Auth, with SMTP through an encrypted PostgreSQL outbox |
| Files | Any S3-compatible store (SeaweedFS locally, AWS S3 possible) |
| Rendering | Sharp and pdf-lib, with bundled fonts and no Chromium |
| Tests | Vitest and Playwright with axe accessibility checks |
| CI | GitHub Actions runs the unit tests only; no deployment |

## Project layout

```text
src/app/         Pages and API routes
src/components/  Interface components
src/features/    Shared rules and types, safe for browser and server
src/server/      Database, rendering, storage and service code
src/config/      Site and environment settings
migrations/      PostgreSQL migrations (applied ones must never be edited)
scripts/         Setup, seed, backup and worker commands
tests/           Unit, integration and browser tests
docs/            Specs, plans, operations notes and screenshots
assets/render/   Fonts bundled for PDF and image rendering
```

The next migration number is the highest in `migrations/` plus one. This project uses a changed version of Next.js, so read `AGENTS.md` and `node_modules/next/dist/docs/` before changing framework code.

## Configuration

`.env.example` documents every setting, and `.env.local` is ignored by Git. Never commit real credentials.

| Setting | Purpose |
|---|---|
| `APP_ENV`, `APP_URL`, `SITE_ADDRESS` | Environment, public address, and the address printed in the watermark |
| `DATABASE_URL`, `MIGRATION_DATABASE_URL` | App and migration database connections |
| `TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL` | Isolated integration test database |
| `BETTER_AUTH_SECRET` | Account secret, generated locally by `npm run db:setup` |
| `SMTP_*` | Account email delivery |
| `S3_*` | Private object storage |
| `AUTH_PUBLIC_REGISTRATION` | Keeps public sign-up closed in deployed environments until enabled |
| `SEARCH_INDEXING` | Production switch for search indexing |
| `AI_PILOT_ENABLED`, `AI_PROVIDER`, `OPENAI_API_KEY` | Optional admin AI pilot |

## Start locally

Requires Node.js 24 LTS and npm. Docker is optional for browsing the interface and required for the supplied local PostgreSQL service.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run db:up
npm run db:setup
npm run db:seed
npm run db:seed:catalogue
npm run storage:check
npm run dev
```

`db:seed:catalogue` fills the local site with a reviewed beta catalogue so everything can be tried at once: 74 lessons across seven subjects, 15 learning paths, every age from 3 to 13 (play-based for 3–5), parent ratings and comments, one comment held for moderation and two open reports. Every page uses one generic placeholder image until real artwork is added in Lesson Studio. It is idempotent; `npm run db:seed:catalogue -- --reset` removes everything it created. See [beta readiness](docs/operations/beta-readiness.md).

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Explore shows only lessons an editor has approved and published. It offers search, individual-age tiles for 3–13, illustrated subject tiles, topic chips, and time, type and difficulty chips. Every choice is a shareable link that keeps the others, and there are no dropdowns. Each lesson page has watermarked previews, guidance, hidden answers, PDF, page and parent-guide downloads, and printing tips. With nothing published yet, Explore says lessons are on their way. Sample lessons now appear only as private development drafts (`db:seed`) and on the design reference page. `/library` holds saved lessons and paths; `/plan` remains a future feature state; `/design-system` is a development reference.

Fonts are bundled locally. Public sample browsing and builds need no database, AI key, AWS account or paid service; accounts need PostgreSQL and SMTP. The local email inbox is [Mailpit](http://127.0.0.1:8025): open verification/reset emails there when testing signup. Use test information; child profiles are not enabled. See [account and database operations](docs/operations/accounts-and-database.md).

The [Lesson Studio](http://127.0.0.1:3000/admin/lessons) is for administrators. Create and verify an account, then explicitly grant admin with `npm run account:role -- YOUR_EMAIL admin`. Refresh your account and choose **Open Lesson Studio**. Create private lessons with one or two complete image pages. Upload each page directly with source/rights details, replace or swap pages, and preview each page on an A4 sheet. Print checks flag soft resolution, poor fit, low greyscale contrast and mixed duplex orientation. After saving, download the lesson PDF, a separate parent guide PDF and print-resolution page images.

Every preview, page image and PDF carries a Entrello footer watermark (icon, wordmark and "Free printable lessons at ‹address›") outside the artwork. The address is `SITE_ADDRESS` when set, otherwise `APP_URL`'s host; set the real domain before launch. Renders are stored privately per revision under `renders/` and regenerated when pages, text, the address or the renderer change. See [storage and studio operations](docs/operations/media-and-studio.md). No default admin account is installed.

### Run everything with one command (Windows)

After the first setup above, this starts everything: the Docker services, the website, the AI worker and the email worker.

```powershell
pwsh -File scripts/start-local.ps1
```

It opens a Windows Terminal window with three tabs: **entrello server**, **entrello ai worker** and **entrello email worker**. If one of them stops, it starts again by itself after 5 seconds. Each one writes a log to `logs\server.log`, `logs\ai.log` and `logs\email.log`, so you can see why it stopped. Closing your editor or Claude does not stop them.

| To | Run |
|---|---|
| Start everything | `pwsh -File scripts/start-local.ps1` |
| Rebuild first, after changing code or switching branches | `pwsh -File scripts/start-local.ps1 -Build` |
| Stop the website and workers (Docker keeps running) | `pwsh -File scripts/start-local.ps1 -Stop` |

To do it by hand instead, run `npm run db:up` and `npm run build`, then run each of these in its own terminal: `npm start`, `npm run ai:worker -- --watch` and `npm run auth:worker`.

### Share it on the internet with a Cloudflare tunnel (Windows)

To use your local Entrello from another laptop, or let a friend test it, share it through a free Cloudflare **quick tunnel**. You need no Cloudflare account or domain. Your computer keeps running everything, and Cloudflare gives it a public `https://…trycloudflare.com` address.

Install `cloudflared` once:

```powershell
winget install --id Cloudflare.cloudflared --exact
```

Then start sharing:

```powershell
pwsh -File scripts/start-tunnel.ps1
```

The script starts the tunnel and saves its address as `APP_URL` in `.env.local`. It also sets `AUTH_TRUSTED_IP_HEADER=cf-connecting-ip`, so sign-in limits count each visitor separately. Then it restarts the website and workers with `scripts/start-local.ps1` so they use the new address. It finishes by printing the link once it answers from the internet. The tunnel runs hidden in the background and writes to `logs\tunnel.log`.

| To | Run |
|---|---|
| Start sharing (or get a new link) | `pwsh -File scripts/start-tunnel.ps1` |
| Rebuild first, after changing code or switching branches | `pwsh -File scripts/start-tunnel.ps1 -Build` |
| Stop sharing and go back to http://127.0.0.1:3000 | `pwsh -File scripts/start-tunnel.ps1 -Stop` |

Good to know:

- **The link changes every time the tunnel starts.** After a restart or reboot, run the script again and send the new link.
- **Use the link on this computer too.** While the tunnel runs, sign-in and saving only work through the tunnel address, not http://127.0.0.1:3000.
- **Anyone with the link can open the site and sign up.** Share it only with people you trust, and stop the tunnel when you are done. Quick tunnels are for testing, and Cloudflare gives them no uptime guarantee.
- **Your computer must stay on and awake**, with the Entrello window open.
- **Sign-up emails do not leave your computer.** They arrive in the local inbox at http://127.0.0.1:8025. To let a tester in, open their confirmation email there and send them the link. Or, after they sign up, confirm their account directly (it prints `UPDATE 1` when it finds the account):

  ```powershell
  docker exec entrello-postgres-1 psql -U entrello -d entrello -c 'UPDATE auth_user SET "emailVerified"=true WHERE email=''friend@example.com'''
  ```

## Admin control centre

Staff (moderators and administrators) see an **Admin** link in the site header that opens the [control centre](http://127.0.0.1:3000/admin). It gathers every staff tool, with live counts: editorial review, moderation, Lesson Studio and the AI pilot (administrators only), the path workshop and beta readiness. Every admin page carries a dark "Admin area" bar with links back to the control centre and to the family site. My account now holds only parent settings, plus a single link to the control centre for staff.

## Subjects and suggestions

Parents choose **Suggest a new subject** next to the subject menu in Explore (`/suggest-subject`), and can see each decision there. Administrators open **Control centre → Subjects** to add a subject with its first topic, add more topics, and add or decline suggestions, with an optional note to the parent. Adding a subject also marks every matching open suggestion as added. A new subject appears in Explore once it has a published lesson. Each subject has an illustration chosen from a library of 16 (the original seven, a general one, and Astronomy, Nature, Languages, Computing, Sport, Cooking, Building and Wellbeing), set when the subject is added and changeable later; it appears on the Explore subject tiles, path filters and lesson and path cards. The library lives in `src/features/subjects/illustrations.ts` and `SubjectArt`. Subject and topic changes, and decisions on suggestions, are restricted to administrators in the database too.

## Lesson tags and counts

A lesson has up to 10 tags, and at least one is required to submit it for review. Tags are versioned with the lesson, match in the Explore search box, and each tag on a lesson page opens Explore filtered by it (`?tag=`). Lesson pages show anonymous totals for prints (the **Print lesson** button), downloads and saves; browsers that ask not to be tracked are not counted. Clicking a page opens it at print resolution with zoom and pan.

## Editorial review

Lessons reach families only after review. In Lesson Studio, **Submit for review** sends a saved, complete draft to the [review queue](http://127.0.0.1:3000/admin/review), which moderators and admins can open. On the review page a reviewer:
- sees the watermarked A4 sheets, the print check, the lesson data and each page's rights;
- records the sources used to check the facts;
- requests changes or rejects with a reason, or approves after confirming every checklist item.

Approval renders the PDF, freezes the revision and can publish it straight away. Published lessons can be unpublished (with a reason) or withdrawn (with a category and reason), which stops every public preview and download. Admins can reinstate a withdrawn lesson. The database enforces these rules and records every step in an append-only history. Grant review access with `npm run account:role -- EMAIL moderator`. See [Spec 10](docs/specs/10-editorial-review.md).

## AI pilot (admin only)

[AI pilot](http://127.0.0.1:3000/admin/ai) turns a short lesson request into a private AI draft. An image model draws each complete page from the request (page 2 with page 1 attached), then a text model reads the finished pages and writes the lesson data (title, goals, guidance, answers and a read-aloud script). It can also plan learning paths, write details for uploaded pages, redraw a page and draw path covers. The same safety rules go with every call, and moderation checks the request, every image and every piece of generated text. See [AI generation](docs/architecture/03-ai-generation.md). Every call is traced with its prompts, response, tokens, cost and latency, and both requests and calls export as CSV for analysis. Drafts open in Lesson Studio marked as unreviewed AI drafts.

The pilot is off by default. For offline local use, set `AI_PILOT_ENABLED=true` and `AI_PROVIDER=fake` in `.env.local`, restart the app, and run the worker:

```powershell
npm run ai:worker -- --watch
```

For real generation, set `AI_PROVIDER=openai` and `OPENAI_API_KEY`. Model ids, prices, the monthly budget (default $25), the per-request cap (default $1.50) and image quality are configurable; see `.env.example` and [Spec 09](docs/specs/09-admin-ai-pilot.md). Admins can pause the pilot instantly from its page.

## Local runtime notes

`npm start`, `npm run dev` and the container set `UV_THREADPOOL_SIZE=16` (`runtime.env`, `Dockerfile`), so image rendering cannot starve sign-in and other work that shares Node's thread pool. Local service URLs use `127.0.0.1`, not `localhost`: on this Windows/Docker Desktop setup, `localhost` database connections intermittently stalled for about 10 seconds. `npm run db:setup` rewrites `.env.local` accordingly.

## Ratings, reviews and reports

Signed-in parents rate lessons and paths from 1 to 5 stars with an optional comment, and report problems from any lesson or path page. Comments with links, contact details or unkind words wait for a moderator; their stars count straight away. Moderators and admins work through [Moderation](http://127.0.0.1:3000/admin/moderation) and see coverage, open items and anonymous daily totals at [Beta readiness](http://127.0.0.1:3000/admin/beta). The database refuses self-rating, duplicates and ratings or reports on content the parent cannot open.

## Beta operations

`npm run beta:check` checks migrations, row-level security, private storage, age and subject coverage and deployment settings (`-- --render` also renders every PDF). `npm run backup` writes a database dump, every media object and a checksummed manifest to `backups/`; `npm run backup:verify` restores it into a scratch database and compares it. `GET /api/health/ready` checks the database and storage for an uptime monitor. `robots.txt` and page metadata keep search engines out unless `SEARCH_INDEXING=true` in production; `sitemap.xml` lists published lessons and paths.

## Learning paths and My Library

Browse [Learning paths](http://127.0.0.1:3000/paths) from Explore. Admins assemble ordered paths at [Path workshop](http://127.0.0.1:3000/admin/paths), which finds any path by search, state, subject, age, length and what it still needs, shown as cards. Each path has one version: an admin edits a published path in place and can add new lessons to it, and families see the change at once. **Duplicate as a new path** makes a separate draft. Sign in to save lessons or paths, then find them in [My Library](http://127.0.0.1:3000/library). Retired saved content remains accessible; withdrawn content is blocked. See [path and library operations](docs/operations/paths-and-library.md).

## My paths and My Plan

Any signed-in parent can make a learning path at [My paths](http://127.0.0.1:3000/my-paths) from lessons saved in their library, filtered by the subject they choose, or open a published path and choose **Adapt this path** for an attributed copy. Reorder lessons with the arrows, a step-number menu or drag-and-drop. Saving changes the path in place; a shared path must still qualify for sharing to save. **Share with the community** publishes a path straight away, without editorial approval, when every lesson is published and its text passes comment screening; it then appears in Learning paths as “Shared by a Entrello parent”. Moderators can stop sharing from a report. [My Plan](http://127.0.0.1:3000/plan) holds optional child profiles (nickname, learning age 3–13 and a card colour, nothing more) and one active plan per child. **Add to my child's plan** on lesson and path pages adds the exact version; removing offers Undo. Only the parent account can see children and plans. Its own paths and lessons are also visible to Entrello administrators, who can edit them (moderators cannot see private ones). See [Spec 16](docs/specs/16-parent-learning-paths.md) and [Spec 17](docs/specs/17-child-profiles-and-planning.md).

## Progress, Continue learning and updates

[My Plan](http://127.0.0.1:3000/plan) is one calendar per account. Drag saved or self-made lessons onto a day, or use **Pick a day** with a date and clock time; a learning path fills the weekdays you choose. **Mark done** records a completion (with Undo), and **Do it again** reopens a lesson without losing its history. A change to a lesson or path shows straight away: new path lessons wait for a day, and done or scheduled lessons stay.

## Parent lessons and creator names

Parents make their own lessons at [My lessons](http://127.0.0.1:3000/my-lessons), using the Lesson Studio editor without the editorial tools. **Submit for review** asks them to confirm the work is theirs and to agree that rights pass to Entrello when it is published (draft [terms](http://127.0.0.1:3000/contribution-terms); legal review needed). Editors see these lessons in the review queue as "From a parent" and use the usual checklist. Parents see each decision and its reason on My lessons. Reviewers never see a parent's unsubmitted drafts or uploads. An optional public creator name (Account → Creator name) credits published lessons and shared paths and opens a creator page at `/creators/<name>`; moderators can hide a name with a reason. See [Spec 20](docs/specs/20-community-contributions.md).

## Local PostgreSQL

```powershell
npm run db:up
npm run db:check
npm run db:down
```

Compose starts PostgreSQL 17 on 127.0.0.1:5432, local Mailpit on ports 1025/8025 and authenticated S3-compatible SeaweedFS on port 8333. Database and storage use persistent named volumes. The example credentials are development-only. `db:setup` applies checksummed migrations to the app and isolated test database and generates a local auth secret and storage configuration. `db:seed` adds private development drafts across ages 3–13. `db:down` retains the volumes. If another service uses these ports, change Compose and `.env.local` together.

Remote/deployed databases require `DATABASE_SSL_MODE=verify-full`; configure a trusted certificate with `DATABASE_CA_FILE` when necessary. Connection-string query options are rejected because node-postgres can use them to override the host or explicit verification settings. Keep the URL server-only.

## Checks

```powershell
npm run check
npm run test:integration
npm run auth:check
npm run storage:check
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite starts the production build on port 3000 when no existing server is running; close an existing dev server to ensure tests use production. Checks cover discovery/navigation, accessibility and the complete signup/verification/sign-in/profile/export/reset/deletion journey through real local email. Integration tests exercise PostgreSQL RLS, frozen revisions, account erasure, reset expiry/replay, session revocation, SMTP-failure privacy and concurrent rate limits. Automated accessibility checks are not a full accessibility audit.

Studio tests additionally exercise actual private S3 upload/read/deletion, two-page editing, image references, stale-save conflicts, lesson duplication, admin in-place edits and admin-only access. Run `npm run storage:cleanup` to reclaim abandoned uploads and process durable physical-deletion jobs; schedule it hourly in deployment. Image uploads accept PNG/JPEG/WebP only and are decoded, metadata-stripped and normalised. All objects remain private; application URLs recheck permissions on every delivery.

`GET /api/health` reports only `{ "status": "ok" }` and is a liveness check, not database readiness. `npm run db:check` performs a real operator-side query with sanitized error output. Development and staging databases are separate from production; never use production credentials for CI.

## Container packaging

```powershell
docker build -t entrello:local .
docker run --rm -p 127.0.0.1:3001:3000 --name entrello-preview entrello:local
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). The non-root container contains standalone Next.js output. Supply account/database runtime environment variables through your chosen secret management system. Do not bake secrets into an image.

The GitHub Actions workflow runs the unit tests on pull requests and pushes to `main`. It has no deployment credentials and does not deploy. Run the integration and browser tests locally, as described in [Checks](#checks).

## Product and architecture records

- [Architecture documentation](docs/architecture/README.md): the system, its data model, AI generation and an AWS deployment plan, with diagrams
- [Spec 00 — charter](docs/specs/00-project-charter.md)
- [Spec 01 — scope and parent validation](docs/specs/01-product-scope.md)
- [Spec 02 — parent experience](docs/specs/02-parent-experience.md)
- [Spec 03 — technical foundation](docs/specs/03-project-foundation.md)
- [Spec 04 — relational model](docs/specs/04-relational-model.md)
- [Spec 05 — parent accounts](docs/specs/05-parent-accounts.md)
- [Spec 06 — private asset storage](docs/specs/06-asset-storage.md)
- [Spec 07 — image page authoring](docs/specs/07-structured-authoring.md)
- [Spec 08 — A4 rendering, PDFs and watermark](docs/specs/08-a4-rendering.md)
- [Spec 09 — admin AI pilot](docs/specs/09-admin-ai-pilot.md)
- [Spec 10 — editorial review](docs/specs/10-editorial-review.md)
- [Spec 11 — public catalogue](docs/specs/11-public-catalogue.md)
- [Spec 12 — curated learning paths](docs/specs/12-curated-learning-paths.md)
- [Spec 13 — personal library](docs/specs/13-personal-library.md)
- [Spec 14 — ratings, reviews and reports](docs/specs/14-ratings-reviews-reports.md)
- [Spec 15 — curated beta readiness](docs/specs/15-curated-beta-readiness.md)
- [Spec 16 — parent learning paths](docs/specs/16-parent-learning-paths.md)
- [Spec 17 — My Plan calendar](docs/specs/17-child-profiles-and-planning.md)
- [Spec 18 — progress and Continue learning](docs/specs/18-progress-and-continue-learning.md)
- [Spec 19 — content updates and plan maintenance](docs/specs/19-content-updates-and-plan-maintenance.md)
- [Spec 20 — community contributions](docs/specs/20-community-contributions.md)
- [Accounts and database operations](docs/operations/accounts-and-database.md)
- [Hosting decision record](docs/decisions/001-portable-postgres-and-deferred-hosting.md)
- [Execution record](docs/superpowers/plans/2026-10-28-specs-00-03.md)
- [Full roadmap](docs/superpowers/specs/2026-10-28-entrello-product-roadmap.md)

PostgreSQL is fixed and Supabase is excluded. Production hosting is intentionally deferred, with AWS under consideration. Better Auth handles accounts; configurable SMTP plus an encrypted PostgreSQL outbox handles account email. Object storage uses the standard S3 API; local SeaweedFS enables development without selecting cloud hosting, and AWS S3 can use the runtime IAM role. Production bucket/IAM/region and AI-job hosting remain future deployment decisions. Optional lesson audio is post-MVP; no audio player is installed here. The AI pilot calls OpenAI over plain HTTPS only when enabled with a key. PDF and sheet rendering run in the web process with bundled fonts (`assets/render`), so no Chromium or system fonts are needed.

## Before launch

Hosting, the production domain and storage are still to be chosen. The community contribution terms need legal review, and the sample lesson art needs replacing with real artwork.

Before beta, recruit parents across all age bands, review real learning materials and finalise operator/market, content rights and privacy policies. No parent research has been fabricated or marked complete by this technical foundation.

## Licence

Private and proprietary. All rights reserved. Bundled fonts keep their own licences in `assets/render/fonts`.
