# Local development

How to set up, run and share Entrello on your own computer. Back to the [README](../../README.md) · [documentation index](../README.md).

- [Requirements and first setup](#requirements-and-first-setup)
- [What you get locally](#what-you-get-locally)
- [Lesson Studio and admin access](#lesson-studio-and-admin-access)
- [Run everything with one command (Windows)](#run-everything-with-one-command-windows)
- [Share it on the internet with a Cloudflare tunnel (Windows)](#share-it-on-the-internet-with-a-cloudflare-tunnel-windows)
- [Local PostgreSQL, email and storage](#local-postgresql-email-and-storage)
- [Configuration](#configuration)
- [Project layout](#project-layout)
- [Local runtime notes](#local-runtime-notes)

## Requirements and first setup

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

`db:seed:catalogue` fills the local site with a reviewed beta catalogue so everything can be tried at once: 74 lessons across seven subjects, 15 learning paths, every age from 3 to 13 (play-based for 3–5), parent ratings and comments, one comment held for moderation and two open reports. Every page uses one generic placeholder image until real artwork is added in Lesson Studio. It is idempotent; `npm run db:seed:catalogue -- --reset` removes everything it created. See [beta readiness](../operations/beta-readiness.md).

After a pull that adds migrations, run `npm run db:migrate`. Never reset or reseed a database that holds real lessons.

## What you get locally

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Explore shows only lessons an editor has approved and published. It offers search, individual-age tiles for 3–13, illustrated subject tiles, topic chips, and time, type and difficulty chips. Every choice is a shareable link that keeps the others, and there are no dropdowns. Each lesson page has watermarked previews, guidance, hidden answers, PDF, page and parent-guide downloads, and printing tips. With nothing published yet, Explore says lessons are on their way. Sample lessons appear only as private development drafts (`db:seed`) and on the design reference page. `/library` holds saved lessons and paths, `/plan` is the My Plan calendar, and `/design-system` is a development reference.

Fonts are bundled locally. Public sample browsing and builds need no database, AI key, AWS account or paid service; accounts need PostgreSQL and SMTP. The local email inbox is [Mailpit](http://127.0.0.1:8025): open verification and reset emails there when testing sign-up. Use test information; child profiles are not enabled. See [account and database operations](../operations/accounts-and-database.md).

## Lesson Studio and admin access

The [Lesson Studio](http://127.0.0.1:3000/admin/lessons) is for administrators. Create and verify an account, then explicitly grant admin with `npm run account:role -- YOUR_EMAIL admin`. Refresh your account and choose **Open Lesson Studio**. No default admin account is installed.

Create private lessons with one or two complete image pages. Upload each page directly with source and rights details, replace or swap pages, and preview each page on an A4 sheet. Print checks flag soft resolution, poor fit, low greyscale contrast and mixed duplex orientation. After saving, download the lesson PDF, a separate parent guide PDF and print-resolution page images. Admins can also download each page's original image, without the footer.

Every preview, page image and PDF carries an Entrello footer watermark (icon, wordmark and "Free printable lessons at ‹address›") outside the artwork. The address is `SITE_ADDRESS` when set, otherwise `APP_URL`'s host; set the real domain before launch. Renders are stored privately per revision under `renders/` and regenerated when pages, text, the address or the renderer change. See [storage and studio operations](../operations/media-and-studio.md).

## Run everything with one command (Windows)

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

## Share it on the internet with a Cloudflare tunnel (Windows)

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

## Local PostgreSQL, email and storage

```powershell
npm run db:up
npm run db:check
npm run db:down
```

Compose starts PostgreSQL 17 on 127.0.0.1:5432, local Mailpit on ports 1025/8025 and authenticated S3-compatible SeaweedFS on port 8333. Database and storage use persistent named volumes. The example credentials are development-only. `db:setup` applies checksummed migrations to the app and isolated test database and generates a local auth secret and storage configuration. `db:seed` adds private development drafts across ages 3–13. `db:down` keeps the volumes. If another service uses these ports, change Compose and `.env.local` together.

Remote or deployed databases require `DATABASE_SSL_MODE=verify-full`; configure a trusted certificate with `DATABASE_CA_FILE` when necessary. Connection-string query options are rejected because node-postgres can use them to override the host or explicit verification settings. Keep the URL server-only.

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
| `AI_PILOT_ENABLED`, `AI_PROVIDER`, `OPENAI_API_KEY` | Optional admin AI pilot and read-aloud audio |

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
docs/            Guides, specs, plans, operations notes and screenshots
assets/render/   Fonts bundled for PDF and image rendering
```

The next migration number is the highest in `migrations/` plus one. This project uses a changed version of Next.js, so read `AGENTS.md` and `node_modules/next/dist/docs/` before changing framework code.

## Local runtime notes

`npm start`, `npm run dev` and the container set `UV_THREADPOOL_SIZE=16` (`runtime.env`, `Dockerfile`), so image rendering cannot starve sign-in and other work that shares Node's thread pool. Local service URLs use `127.0.0.1`, not `localhost`: on this Windows and Docker Desktop setup, `localhost` database connections intermittently stalled for about 10 seconds. `npm run db:setup` rewrites `.env.local` accordingly.

`npm start` serves the last production build from `.next/standalone`, which reads its static files only at startup. After `npm run build`, restart it. A build cannot replace that folder while the server is running, so stop the server first.
