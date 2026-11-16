# 1. System architecture

This page explains how Entrello's parts fit together: what runs, what each part owns, and how a request moves through the system. Read it before changing anything that crosses a boundary (database access, storage, rendering, background work, AI).

Diagrams use [Mermaid](https://mermaid.js.org/), which GitHub renders in place.

## 1.1 The system on one page

Entrello is **one Next.js application** plus a few **background processes** that share one **PostgreSQL** database and one **private S3-compatible bucket**. There is no separate API service, no message broker and no cache server: queues live in PostgreSQL tables, and files are always served through the app.

```mermaid
flowchart LR
  subgraph Users
    P[Parents<br/>browser]
    S[Editors and admins<br/>browser]
  end

  subgraph App["Entrello web app (Next.js 16, Node 24)"]
    UI[Pages<br/>src/app]
    API[API routes<br/>src/app/api]
    SVC[Services<br/>src/server]
    R[Renderer<br/>Sharp + pdf-lib]
  end

  subgraph Workers["Background processes (scripts/)"]
    AIW[AI worker<br/>ai:worker --watch]
    EW[Email worker<br/>auth:worker]
    JOBS[Scheduled jobs<br/>storage:cleanup, auth:prune, backup]
  end

  DB[(PostgreSQL 17<br/>row-level security)]
  S3[(Private object storage<br/>S3 API)]
  OAI[OpenAI API]
  SMTP[SMTP server]

  P & S --> UI
  P & S --> API
  UI --> SVC
  API --> SVC
  SVC --> R
  SVC --> DB
  SVC --> S3
  R --> S3
  API -- read-aloud audio<br/>Realtime WebSocket --> OAI
  AIW --> DB
  AIW --> S3
  AIW --> OAI
  EW --> DB
  EW --> SMTP
  JOBS --> DB
  JOBS --> S3
```

| Part | What it is | Started by | Talks to |
|---|---|---|---|
| Web app | Next.js App Router, standalone output (`.next/standalone/server.js`) | `npm start` locally, `node server.js` in the container | PostgreSQL, storage, OpenAI (read-aloud only) |
| AI worker | Polls the AI request queue every 3 s and runs one request at a time | `npm run ai:worker -- --watch` | PostgreSQL, storage, OpenAI |
| Email worker | Sends queued account emails (verification, reset) every second | `npm run auth:worker` | PostgreSQL, SMTP |
| Media cleanup | Deletes abandoned uploads and processes deletion jobs. Run hourly | `npm run storage:cleanup` | PostgreSQL, storage |
| Auth prune | Removes expired sessions and verifications, day-old rate-limit rows and finished outbox emails. Run daily | `npm run auth:prune` | PostgreSQL |
| Backup | Database dump, every stored object and a checksummed manifest | `npm run backup` | PostgreSQL, storage |
| Migrations | Applies checksummed SQL files in `migrations/` in order | `npm run db:migrate` | PostgreSQL (owner role) |

Locally, `compose.yaml` runs PostgreSQL 17, SeaweedFS (S3-compatible storage) and Mailpit (a test SMTP inbox). Nothing else is needed, and the AI pilot can run offline with `AI_PROVIDER=fake`.

## 1.2 Code layout and dependency direction

```mermaid
flowchart TD
  app["src/app<br/>pages and API routes"] --> components["src/components<br/>React UI"]
  app --> server["src/server<br/>services: database, storage, render, AI"]
  components --> features["src/features<br/>shared rules, types, validation"]
  server --> features
  server --> config["src/config<br/>environment settings"]
  scripts["scripts/<br/>workers and operator commands"] --> server
  components -. "type-only imports" .-> server
```

- **`src/features`** holds rules shared by browser and server: document validation (`features/authoring/document.ts`, `features/paths/document.ts`), AI input checks, catalogue filters. It must not import server code.
- **`src/server`** is server-only. `db/client.ts` imports `server-only`, so a client component that reaches the database fails the build. Components may import **types** from the server, never values.
- **`src/app/api/**/route.ts`** files are thin: they authenticate (`src/server/authoring/http.ts`), parse input, call one service function and turn `ContentError` into an HTTP status (`apiError`).
- **`scripts/`** reuse the same services, so workers and the web app share the same rules.

| Server module | Owns |
|---|---|
| `db/` | Connection pool, migrations runner, `withContentActor` |
| `auth/` | Better Auth set-up, sessions, email outbox, rate limits |
| `authoring/` | Lesson documents: create, edit, duplicate, delete. Also request helpers (`http.ts`) |
| `editorial/` | Review, approval, publishing, withdrawal, sources |
| `catalogue/` | Public Explore search, lesson pages, related lessons |
| `paths/` | Curated and parent learning paths, path workshop, planned lessons |
| `library/`, `plans/` | Saved lessons and paths. The My Plan calendar, assignments and progress |
| `community/`, `creators/`, `contributions/` | Ratings, reviews, reports, creator names, parent contributions |
| `media/` | Uploads, image normalisation, private storage, signed links, deletion |
| `render/` | A4 PDFs, page images, previews, cards and watermark |
| `ai/` | AI requests, the pipeline, providers, prompts, pricing |
| `voice/` | Read-aloud audio for AI lessons |
| `subjects/`, `admin/`, `beta/` | Subjects and topics, the control centre and beta readiness |

## 1.3 How a request reaches the database

Every database call that touches content runs inside `withContentActor` (`src/server/db/content-context.ts`):

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as API route
  participant A as Better Auth
  participant S as Service
  participant PG as PostgreSQL

  B->>R: HTTP request with session cookie
  R->>A: read session (adminRequest / memberRequest)
  A->>PG: auth_session, auth_user, app_profile
  A-->>R: actor id and role
  R->>S: service(pool, actor.id, input)
  S->>PG: BEGIN
  S->>PG: SET LOCAL ROLE entrello_content
  S->>PG: set_config('entrello.user_id', actor)
  S->>PG: queries, filtered by row-level security
  S->>PG: COMMIT (or ROLLBACK on error)
  S-->>R: result or ContentError(status)
  R-->>B: JSON, file or error
```

Security is enforced twice. The service checks the role (`assertAdmin`, `assertReviewer`), and the database enforces it again:

- **Database roles.** `entrello` owns the schema and runs migrations. `entrello_runtime` is the login the app uses; it has no table rights of its own. It only switches into `entrello_content`, a `NOLOGIN` role that row-level security applies to (`NOBYPASSRLS`).
- **Row-level security.** Policies call `app_actor()`, `app_is_admin()` and `app_can_review()`, which read `entrello.user_id` set for the transaction. A parent can only see their own drafts, library and plan, even if a service has a bug.
- **Triggers** guard editorial rules: frozen approved revisions, allowed status changes, the contribution agreement and an append-only `editorial_event` history.
- **Public reads** pass `actor = null`, so RLS shows only approved public content.

Never pass an id taken from a form as the actor. It must come from the verified session.

## 1.4 Files: uploads, storage and delivery

The bucket is **private**. Browsers never get a bucket URL. Every file goes through the app, which rechecks permission on each delivery.

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Web app
  participant PG as PostgreSQL
  participant S3 as Private bucket

  Note over B,S3: Upload (Lesson Studio)
  B->>W: POST image (PNG, JPEG or WebP)
  W->>W: decode, strip metadata, normalise to WebP (Sharp)
  W->>S3: put media/<id>/original.webp and preview
  W->>PG: media_asset (state ready, rights, licence)

  Note over B,S3: Delivery
  B->>W: GET /api/media/<id>/file?variant&expires&signature
  W->>W: verify HMAC signature (60 s lifetime, bound to the viewer)
  W->>PG: may this actor open this asset?
  W->>S3: get object
  W-->>B: bytes, private no-store, sandboxed
```

- **Keys.** Images are `media/<uuid>/original.webp` plus a preview. Renders live under `renders/`, and read-aloud audio under `audio/<revision>/<script hash>.mp3`.
- **Signed links** (`media/links.ts`) are HMAC-SHA256 over the asset, variant, viewer and expiry, signed with `BETTER_AUTH_SECRET`, and expire within 60 seconds.
- **Deletion** is durable. Removing an asset queues its keys in `media_deletion`, and `storage:cleanup` deletes the objects and retries on failure.

## 1.5 Rendering lessons

PDFs, print-resolution page images, previews and card images are made **inside the web process** with Sharp and pdf-lib, using fonts bundled in `assets/render`. There is no Chromium.

```mermaid
flowchart LR
  Req[GET lesson PDF or page] --> FP{Stored render with<br/>the same fingerprint?}
  FP -- yes --> Serve[Serve from storage<br/>ETag = fingerprint]
  FP -- no --> Lim[Rate limit per account or IP<br/>max 2 renders per process]
  Lim --> Draw[Compose A4 sheet,<br/>add watermark, write PDF]
  Draw --> Store[Store under renders/,<br/>record in lesson_render]
  Store --> Serve
```

The fingerprint covers the pages, the text, the watermark address and the renderer version. A change to any of them makes a new file. Published lessons are cached for 5 minutes in the browser and drafts are checked every time. `UV_THREADPOOL_SIZE=16` (`runtime.env`, `Dockerfile`) stops rendering from starving sign-in and database work that share Node's thread pool.

## 1.6 Accounts and email

[Better Auth](https://better-auth.com/) handles sign-up, sign-in, email verification, password reset and sessions, stored in the `auth_*` tables. Roles (`parent`, `moderator`, `admin`) live in `app_profile` and are granted by an operator with `npm run account:role -- EMAIL admin`.

Emails are not sent during the request. They are written, encrypted, to `auth_email_outbox` in the same transaction, and the email worker sends them with retries and expiry. A failed SMTP server therefore never blocks sign-up or leaks whether an address exists. Public sign-up stays closed (`AUTH_PUBLIC_REGISTRATION=false`) until it is switched on.

## 1.7 Background work and queues

There is no message broker. Each queue is a PostgreSQL table that a worker claims with `FOR UPDATE SKIP LOCKED`, so two workers never take the same job.

| Queue table | Worker | Claimed by | Retries |
|---|---|---|---|
| `generation_request` | AI worker | `claim_generation_request()`: oldest `queued`, or `running` with an expired 15-minute lock | Each provider call is retried 3 times. A crashed request is picked up again from its checkpoint |
| `auth_email_outbox` | Email worker | `pending` rows whose `available_at` has passed, or `sending` rows locked over 5 minutes | Exponential backoff up to 1 hour; `failed` after 6 attempts, `expired` once the link would no longer work |
| `media_deletion` | `storage:cleanup` | Rows whose `available_at` has passed | `attempts` counter with backoff |

The web app shows queue progress by polling (for example, the path editor checks planned lessons every 4 seconds). There are no websockets.

## 1.8 AI and voice

The AI pilot is admin-only and off by default. The web app only **queues** requests; the AI worker does every OpenAI call. Read-aloud audio is the exception: an admin's click opens an OpenAI Realtime session (`gpt-realtime-2.1-mini`) directly from the web process. Audio tags in older scripts are removed first, the MP3 goes to storage, and each generation is recorded in `read_aloud_charge` so it counts toward the monthly AI budget. See [3. AI generation](03-ai-generation.md).

## 1.9 Main user journeys

```mermaid
flowchart LR
  subgraph Make["Making content (staff and parents)"]
    A1[Lesson Studio or My lessons:<br/>draft with 1–2 A4 pages] --> A2[Submit for review]
    AI[AI pilot draft] --> A1
    A2 --> A3[Review queue:<br/>checklist, sources]
    A3 -- approve --> A4[Approved revision,<br/>frozen, rendered]
    A3 -- changes or reject --> A1
    A4 --> A5[Published: public visibility]
  end
  subgraph Use["Using content (parents)"]
    A5 --> B1[Explore and lesson pages]
    B1 --> B2[Print or download<br/>watermarked PDF]
    B1 --> B3[Save to library]
    B1 --> B4[Add to My Plan]
    B4 --> B5[Mark done, continue learning]
    B3 --> B6[Build or adapt a path]
  end
  A5 --> P1[Curated learning paths]
  P1 --> B1
```

## 1.10 Configuration

All settings come from environment variables, read and validated in `src/config/*`. `.env.example` lists every one. Code reads them once at start-up, so **changing a setting needs a restart**. The groups are:

- **App:** `APP_ENV`, `APP_URL`, `SITE_ADDRESS`, `SEARCH_INDEXING`
- **Database:** `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `DATABASE_SSL_MODE` (`verify-full` when deployed), `DATABASE_CA_FILE`
- **Accounts and email:** `BETTER_AUTH_SECRET`, `SMTP_*`, `AUTH_PUBLIC_REGISTRATION`, `AUTH_TRUSTED_IP_HEADER`
- **Storage:** `S3_ENDPOINT` (omit on AWS), `S3_REGION`, `S3_BUCKET`, and static keys only for local use
- **AI:** `AI_PILOT_ENABLED`, `AI_PROVIDER`, `OPENAI_API_KEY`, the model defaults, budgets and `AI_PRICING_JSON`
- **Voice:** `VOICE_PROVIDER`, `VOICE_MODEL`, `VOICE_NAME`, `VOICE_STYLE`, `VOICE_PRICING_JSON` (uses `OPENAI_API_KEY`)

The npm scripts start Node with `--use-system-ca`, so HTTPS calls trust the operating system's certificates. This matters on machines where antivirus or a proxy inspects HTTPS.

## 1.11 Health and operations

- `GET /api/health` returns `{"status":"ok"}`. It is a liveness check only and doesn't touch the database.
- `GET /api/health/ready` checks the database and storage, and is meant for an uptime monitor.
- `npm run beta:check` checks migrations, RLS, private storage, catalogue coverage and deployment settings.
- `npm run backup` and `npm run backup:verify` make a backup and test restoring it into a scratch database.

## 1.12 Rules that keep the system safe

1. Applied migrations are never edited, because the runner compares checksums. Add a new numbered file instead.
2. Services always run inside `withContentActor` with the verified actor. Don't use the owner connection in app code.
3. No public bucket and no long-lived file URLs. Deliver files through the app with signed, short-lived links.
4. Long or paid work goes on a queue table, not into a web request (read-aloud is the one exception).
5. The UI never uses `window.confirm`, `alert` or `prompt`. Use `confirmAction` and on-page status text (see `AGENTS.md`).
