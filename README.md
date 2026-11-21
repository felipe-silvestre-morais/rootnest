# Entrello

A parent-led learning web app for children aged **3–13**. Parents find short, printable lessons, teach them at home, and follow learning paths at their own pace. Every lesson is reviewed by an editor before it is published.

> **Status:** private beta preparation. Specs 00–20 are implemented and hosting is deliberately undecided. See [Before launch](#before-launch).

| Explore lessons | Lesson page |
|---|---|
| ![Explore showing Geography lesson cards made by Entrello and by parents](docs/screenshots/explore-lessons.png) | ![A lesson page with its A4 sheet, share, save and plan buttons, and tags](docs/screenshots/lesson.png) |

## What it does

- **Parents** explore lessons by age, subject and more, print or download them as watermarked A4 sheets, save them, build their own learning paths, plan them on a calendar and track progress. They can contribute lessons for review, and rate, review and report content.
- **Premium** opens every lesson, with printing, answers and read-aloud audio. Free parents see a protected preview of Premium lessons.
- **Staff** get an admin control centre: Lesson Studio, editorial review, subjects, moderation, the path workshop, beta tools and an optional AI pilot.

More in [Features](docs/guides/features.md).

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

## Quick start

Requires Node.js 24 LTS, npm and Docker.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run db:up
npm run db:setup
npm run db:seed:catalogue
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Account emails arrive in the local inbox at [http://127.0.0.1:8025](http://127.0.0.1:8025). To use the admin tools, sign up, then run `npm run account:role -- YOUR_EMAIL admin`.

On Windows, `pwsh -File scripts/start-local.ps1` starts the site and its workers together. See [Local development](docs/guides/local-development.md) for the full setup, configuration and sharing through a tunnel.

## Checks

```powershell
npm run check
npm run test:integration
npm run test:e2e
```

See [Testing and operations](docs/guides/testing-and-operations.md) for every check, backups and container packaging.

## Documentation

- [Local development](docs/guides/local-development.md): setup, running, sharing, configuration and project layout
- [Features](docs/guides/features.md): what each part of the app does, with screenshots
- [Testing and operations](docs/guides/testing-and-operations.md): checks, beta operations, containers and CI
- [Architecture](docs/architecture/README.md): the system, data model, AI generation and deployment plan
- [Documentation index](docs/README.md): all specs, operations notes and decision records

This project uses a changed version of Next.js. Read `AGENTS.md` before changing framework code.

## Before launch

Hosting, the production domain and storage are still to be chosen. The community contribution terms need legal review, and the sample lesson art needs replacing with real artwork. Payments are mocked: Premium checkout takes no money yet.

Before beta, recruit parents across all age bands, review real learning materials and finalise operator and market, content rights and privacy policies. No parent research has been fabricated or marked complete by this technical foundation.

## Licence

Private and proprietary. All rights reserved. Bundled fonts keep their own licences in `assets/render/fonts`.
