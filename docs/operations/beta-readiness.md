# Beta readiness and operations (Spec 15)

## Try the seeded beta locally

```powershell
npm run db:up
npm run db:setup
npm run db:seed:catalogue
npm run build
npm start
```

Open http://127.0.0.1:3000/explore. To see the staff pages, sign up (the confirmation email is in Mailpit at http://127.0.0.1:8025), then run `npm run account:role -- you@example.com moderator` (or `admin` for Lesson Studio too) and open **Moderation** and **Beta readiness** from your account page.

What the seed creates (development databases only, through the real editorial and path services):

| | |
|---|---|
| Accounts | `seed-editorial` (admin, owns all content) and six fixture parents. None has a password, so none can sign in. |
| Lessons | 74 published lessons in seven subjects and 28 topics; ages 3–13; 9–34 lessons per age; play-based lessons for ages 3–5 |
| Paths | 15 published paths; at least two for ages 3–5 and at least three for every other age |
| Feedback | About 170 ratings with some comments, one comment held for a link, two open reports (a printing problem and a comment) |
| Images | One generic, wordless A4 placeholder page (`rootnest-placeholder-page.png`) shared by every lesson page. Page descriptions say it is a placeholder. |

Answers that refer to page details (for example a grid square or a decoded word) describe the intended artwork, not the placeholder. When real artwork is ready, open each lesson in Lesson Studio as an admin, replace the page and choose **Save changes**; families see it straight away and ratings stay with the lesson.

`npm run db:seed:catalogue -- --reset` removes the seeded lessons, paths, accounts, their ratings and reports, and anyone's saves of them. `-- --no-render` skips warming page-1 previews.

## Try My paths and My Plan (Specs 16–17)

Sign in as any parent and save a few lessons from Explore first: paths are built from your library. Then open a learning path and choose **Adapt this path**, or go to **My Library → My paths → Make a new path**. Choose **Share with the community** on a saved path and find it under **Learning paths → Shared by parents**. A moderator can stop sharing from a report in **Moderation** (tick “Also stop sharing this path”). Then open **My Plan**, add a child (the first time, confirm what is kept), and use **Add to my child's plan** on lesson and path pages. `npm run db:seed:catalogue -- --reset` also removes plan entries and parent paths that use seeded lessons.

## Try progress and updates (Specs 18–19)

With lessons in My Plan, use **Mark done**, **Undo** and **Do it again** on the plan, then open the home page (`/`) to see **Continue learning**. To see a lesson change, edit a planned lesson in Lesson Studio as an admin and save it, then reload the plan: the new title shows straight away and its completion stays.

## Try parent lessons (Spec 20)

As a parent, open **My Library → My lessons → Make a lesson**, upload a page image, save, and choose **Submit for review**. As a moderator or admin, open **Editorial review**: the lesson is labelled "From a parent". Approve and publish it, then set a creator name under **My account → Creator name** and open the lesson in Explore. Before public launch, have the [contribution terms](/contribution-terms) reviewed by a lawyer; the terms version is `rootnest-contribution-2026-10`.

## Readiness check

`npm run beta:check` prints ✓, ! or ✗ for each check and exits 1 on any failure:

- every migration applied; row-level security on every table the content role can reach; the content role and app role cannot bypass it
- private storage reachable with credentials and refusing anonymous downloads
- coverage: at least 5 lessons and a path for every age 3–13, 3 lessons per subject, 4 play-based early-years lessons
- moderation items waiting
- deployment settings: https `APP_URL`, `SITE_ADDRESS`, `AUTH_TRUSTED_IP_HEADER`, authenticated SMTP, `DATABASE_SSL_MODE=verify-full`, https storage, indexing and registration. Warnings locally, failures in production.
- latest backup no older than 26 hours (a failure in production)

Add `-- --render` to render every published lesson PDF.

## Monitoring

- `GET /api/health`: liveness only.
- `GET /api/health/ready`: database `SELECT 1` (2 s) and private bucket check (3 s). It returns `{"status":"ok"}` or HTTP 503 `{"status":"unavailable"}`, with no details. Point the uptime monitor here, every minute, and alert after two failures.
- Logs are JSON lines on stdout (one `event` name each, no request bodies, emails, network addresses or search text). Metrics, traces, dashboards and alert rules are described in [observability.md](observability.md); production sends them to Grafana Cloud.
- Schedule `npm run storage:cleanup` hourly and `npm run auth:prune` daily. Both report `rootnest.job.last_success`, and `ScheduledJobMissed` fires if one stops.

## Backups and restore

- `npm run backup` writes `backups/<timestamp>/`: `database.dump` (pg_dump custom format), `media/` (every object in the bucket) and `manifest.json` (checksums, row counts, migrations). Locally, pg_dump runs inside the Compose container when it is not installed. Set `BACKUP_DIR` to change the location.
- Backups contain personal data. Encrypt them at rest, keep them off the web server and delete them after 30 days.
- `npm run backup:verify` is the restore drill. It checks every checksum, restores the dump into a scratch database `rootnest_restore_drill`, compares row counts, migrations and row-level security, then drops the scratch database. Run it weekly and after every schema change.
- Restoring for real (manual, with the site in maintenance):
  1. Stop the app and workers.
  2. `pg_restore --clean --if-exists --dbname=$MIGRATION_DATABASE_URL backups/<timestamp>/database.dump`. The `rootnest_content` and runtime roles must already exist on a new server; run `npm run db:setup` against an empty database first.
  3. Upload `media/` back to the private bucket with the same keys.
  4. `npm run beta:check -- --render`, then start the app.

## Privacy-conscious funnel totals

`funnel_daily` holds one counter per UTC day and event: Explore visit, search, lesson view, path view, download, save, sign-up, rating and report. Nothing else is stored: no account ids, addresses, user agents, cookies or search words. Requests with `Sec-GPC: 1` or `DNT: 1` are not counted, so totals are a lower bound. Staff see 14 days at `/admin/beta`.

## SEO

`robots.txt` disallows everything unless `APP_ENV=production` and `SEARCH_INDEXING=true`. Then it allows public pages, blocks account, admin and saved-version pages, and points to `sitemap.xml`, which lists every published lesson and path. Lesson and path pages set canonical addresses, Open Graph details and `LearningResource` structured data with age range, time and rating. Turn indexing on only when the beta is public and the domain is final.

## Testing with parents across the age range

Recruit 8–12 families so every age band is covered by at least two children: 3–5, 6–8, 9–11 and 12–13. Include parents who print on a phone, families without a printer, and at least one parent using a screen reader or zoom.

Over one or two weeks, each family:

1. Finds a lesson for their child's age from Explore, without help. Note the time and any wrong turns.
2. Downloads and prints it (or uses it on screen), teaches it with the parent guide and rates it.
3. Follows one learning path for at least two lessons and saves it to My Library.
4. Reports anything wrong using **Report a problem**.

Afterwards, a 15-minute call asks: Was the age right? How long did it really take? What did your child enjoy or struggle with? Would you come back next week?

Success before opening the beta wider: at least 80% find a suitable lesson in under three minutes, no unresolved safety or factual report, a median rating of 4 or more for each age band, and no printing failure without a workaround. Record findings in `docs/research/`. Never collect children's names, photos or work.

## Launch checklist

- [ ] `npm run beta:check -- --render` passes in production with no failures
- [ ] `npm run backup` scheduled daily, `npm run backup:verify` passed this week
- [ ] uptime monitor on `/api/health/ready` (Grafana Synthetic Monitoring, see observability.md)
- [ ] Grafana Cloud stack set up, alert rules synced, the contact point and the Watchdog dead man's switch tested
- [ ] real artwork has replaced the placeholder for every lesson shown
- [ ] privacy notice completed (operator, purposes, legal bases, providers, retention, rights)
- [ ] moderators named, with a target of answering reports within two working days
- [ ] contribution terms (rights pass to Rootnest) reviewed by a lawyer
- [ ] `AUTH_PUBLIC_REGISTRATION=true` and `SEARCH_INDEXING=true` when the beta opens
