# Spec 03 — Project and deployment foundation

Status: implemented locally; see execution record for actual checks and limits.

## Technology and boundaries

Node.js 24 LTS, TypeScript, Next.js App Router, React and Tailwind CSS form a modular monolith. Accessible local UI primitives use shadcn-style composition rather than installing a full component library before it is needed. Lucide icons and bundled fonts are presentation dependencies. Vitest covers nontrivial filtering/configuration behaviour; Playwright exercises parent navigation and axe checks representative pages.

PostgreSQL is the selected database. Use node-postgres and Drizzle with explicit migrations; schema/domain tables start in Spec 04. The server-only connection is lazy: viewing the design foundation does not require a database or expose credentials. A database readiness command performs a real SELECT 1 and reports a sanitized failure.

Local development uses PostgreSQL 17 in Docker Compose, bound to localhost, with persistent storage and a health check. Local credentials are deliberately development-only. A production database connection must use a PostgreSQL URL and validated TLS configuration; disabling certificate verification is not a deployment shortcut.

Do not select or provision production hosting in this spec: the owner explicitly deferred it. ADR 001 compares AWS candidates and records the point at which provider-dependent implementation is required. Containerise the web app with standalone Next.js output so a deployment is portable. CI checks on pull requests and builds a container using placeholder public configuration; no production secrets or deployment workflow.

## Structure

- `src/app`: routes, metadata and route-level states.
- `src/components`: shared shell, semantic controls and learning illustrations.
- `src/features/discovery`: sample lesson fixtures, query parsing and filtering; replace with published data in Spec 11.
- `src/config`: explicit public app metadata and validated server settings.
- `src/server/db`: lazy server-only PostgreSQL access; no browser database client.
- `tests`: behaviour and end-to-end checks.
- `docs/specs`, `docs/decisions`, `docs/research`: product/architecture records and pending field validation.

## Environments and operations

The same source/build runs in development, staging and production, configured at runtime. Keep `.env*` ignored except `.env.example`. Do not add AI, AWS or billing credentials before their specs. Structured health output contains no version, host, credentials or database details. Liveness is independent of database availability; the database readiness script is operator-only.

Install from the committed lockfile with `npm ci`. Scripts support dev, build, start, typecheck, lint, unit tests, browser tests and database readiness. CI uses isolated PostgreSQL and runs static checks, tests, production build, browser tests and container build. Database migration generation is introduced with the first real schema rather than shipping dummy business tables.

## Acceptance

Clean install, typecheck, lint, unit tests and production build pass. Representative mobile/desktop parent journeys and accessibility checks pass. `/api/health` returns minimal liveness JSON. PostgreSQL readiness succeeds against a real test database when Docker is available. Container packaging and real local database execution are verified when the environment permits; never claim success from configuration alone.

Out of scope: production AWS resources, public deployment, domain/schema implementation, authentication, uploads, storage billing, AI calls and audio generation. Provider contracts are not represented by speculative abstraction code.
