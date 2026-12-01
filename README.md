# Entrello

**Short, printable lessons for children aged 3–13, taught at home by their parents.**

Parents browse lessons by age and subject, print them as A4 sheets, and follow learning paths at their own pace. Every lesson is checked by an editor before it is published.

![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-RLS-4169E1?logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Vitest%20%7C%20Playwright-6E9F18)

| Explore lessons | A learning path |
|---|---|
| ![Geography lesson cards, each showing a preview of its printable sheet](docs/screenshots/explore-lessons.png) | ![A Geography learning path with six lessons for ages 3–13](docs/screenshots/path.png) |

> **Status:** a working product in private-beta preparation. Hosting, payments and real lesson artwork are still to come. See [Roadmap](#roadmap).

## Features

**For parents**
- Find lessons by age, subject, length and style.
- Print or download watermarked A4 sheets and PDFs.
- Save lessons, build learning paths and plan them on a calendar.
- Track progress, rate and review lessons, and suggest new ones for editors to check.

**Premium**
- Every lesson, with printing, answer sheets and read-aloud audio.
- Free accounts see a protected preview of Premium lessons.

**For staff**
- A control centre with Lesson Studio, editorial review, moderation and a learning-path workshop.
- An optional AI assistant that drafts lessons and images within a monthly spending limit. Editors still review every draft.

More detail and screenshots: [Features guide](docs/guides/features.md).

## Engineering highlights

- **Security in the database.** PostgreSQL row-level security enforces who can see and change each record. The app connects with a restricted role, and migrations run with a separate one.
- **Reliable email.** Account emails go through an encrypted outbox table and a worker. A slow or failed mail server never blocks a sign-up.
- **Rendering without a browser.** Lesson pages, previews and PDFs are made with Sharp and pdf-lib and bundled fonts. No headless Chrome is needed.
- **Cost-controlled AI.** AI requests go through a queue with per-request and monthly budgets, retries and a full trace. A fake provider keeps tests offline.
- **Observability.** Structured JSON logs, OpenTelemetry traces and metrics, Grafana dashboards and tested alert rules.
- **Tested end to end.** Unit and integration tests with Vitest, browser tests with Playwright, and automatic accessibility checks with axe.
- **Documented decisions.** Numbered specs, architecture notes and decision records are kept in [`docs/`](docs/README.md).

## Tech stack

| Area | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Data | PostgreSQL, hand-written checksummed migrations, row-level security |
| Accounts | Better Auth, with SMTP through an encrypted outbox |
| Files | Any S3-compatible store (SeaweedFS locally) |
| Rendering | Sharp and pdf-lib |
| Monitoring | OpenTelemetry, Prometheus, Grafana |
| Tests | Vitest, Playwright, axe |
| CI | GitHub Actions: dependency audit and unit tests |

## How it fits together

```mermaid
flowchart LR
    Parent([Parent's browser]) --> App[Next.js app]
    Staff([Editor / admin]) --> App
    App --> DB[(PostgreSQL<br/>row-level security)]
    App --> S3[(S3 storage<br/>lesson pages & PDFs)]
    DB --> Workers[Background workers<br/>email · AI · rendering]
    Workers --> DB
    Workers --> S3
    Workers --> SMTP[Email]
```

The full picture is in the [architecture docs](docs/architecture/README.md).

## Run it locally

You need Node.js 24, npm and Docker.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run db:up
npm run db:setup
npm run db:seed:catalogue
npm run dev
```

Then open http://127.0.0.1:3000. Sign-up emails arrive in the local inbox at http://127.0.0.1:8025.

To use the admin tools, sign up and then run:

```powershell
npm run account:role -- YOUR_EMAIL admin
```

On Windows, `pwsh -File scripts/start-local.ps1` starts the site and its workers together. The [local development guide](docs/guides/local-development.md) covers configuration and more.

## Tests

```powershell
npm run check              # lint, type check and unit tests
npm run test:integration   # tests against a real database
npm run test:e2e           # browser tests with accessibility checks
```

See [Testing and operations](docs/guides/testing-and-operations.md) for backups and container builds.

## Documentation

| Guide | What it covers |
|---|---|
| [Local development](docs/guides/local-development.md) | Setup, configuration and project layout |
| [Features](docs/guides/features.md) | What each part of the app does |
| [Testing and operations](docs/guides/testing-and-operations.md) | Checks, backups, containers and CI |
| [Architecture](docs/architecture/README.md) | System design, data model, AI pipeline and hosting plan |
| [Documentation index](docs/README.md) | All specs, operations notes and decision records |

## Roadmap

- Choose hosting, the production domain and storage. A proposed AWS plan is in the [architecture docs](docs/architecture/04-aws-deployment-plan.md).
- Connect real payments. Premium checkout is mocked today and takes no money.
- Replace sample lesson art with real artwork.
- Run a beta with parents across all age bands, and finalise the privacy and content policies.

## Licence

Copyright © 2026 Felipe Silvestre Morais. All rights reserved.

This code is public so it can be read and reviewed. It is not licensed for reuse. Bundled fonts keep their own licences in `assets/render/fonts`.
