# Entrello documentation

Back to the [README](../README.md).

## Guides

- [Local development](guides/local-development.md): first setup, running everything with one command, sharing through a Cloudflare tunnel, local services, configuration and project layout
- [Features](guides/features.md): screenshots, free and Premium, read-aloud, admin tools, review, the AI pilot, paths, My Plan and parent contributions
- [Testing and operations](guides/testing-and-operations.md): checks, beta operations, container packaging and CI

## Architecture and decisions

- [Architecture documentation](architecture/README.md): the system, its data model, AI generation and an AWS deployment plan, with diagrams
- [Hosting decision record](decisions/001-portable-postgres-and-deferred-hosting.md)

PostgreSQL is fixed and Supabase is excluded. Production hosting is intentionally deferred, with AWS under consideration. Better Auth handles accounts; configurable SMTP plus an encrypted PostgreSQL outbox handles account email. Object storage uses the standard S3 API; local SeaweedFS enables development without choosing cloud hosting, and AWS S3 can use the runtime IAM role. Production bucket, IAM, region and AI-job hosting remain future deployment decisions. The AI pilot and read-aloud audio call OpenAI over HTTPS only when enabled with a key. PDF and sheet rendering run in the web process with bundled fonts (`assets/render`), so no Chromium or system fonts are needed.

## Operations

- [Accounts and database](operations/accounts-and-database.md)
- [Media and Lesson Studio](operations/media-and-studio.md)
- [Paths and library](operations/paths-and-library.md)
- [Beta readiness](operations/beta-readiness.md)
- [Observability](operations/observability.md)

## Product specs

- [Spec 00 — charter](specs/00-project-charter.md)
- [Spec 01 — scope and parent validation](specs/01-product-scope.md)
- [Spec 02 — parent experience](specs/02-parent-experience.md)
- [Spec 03 — technical foundation](specs/03-project-foundation.md)
- [Spec 04 — relational model](specs/04-relational-model.md)
- [Spec 05 — parent accounts](specs/05-parent-accounts.md)
- [Spec 06 — private asset storage](specs/06-asset-storage.md)
- [Spec 07 — image page authoring](specs/07-structured-authoring.md)
- [Spec 08 — A4 rendering, PDFs and watermark](specs/08-a4-rendering.md)
- [Spec 09 — admin AI pilot](specs/09-admin-ai-pilot.md)
- [Spec 10 — editorial review](specs/10-editorial-review.md)
- [Spec 11 — public catalogue](specs/11-public-catalogue.md)
- [Spec 12 — curated learning paths](specs/12-curated-learning-paths.md)
- [Spec 13 — personal library](specs/13-personal-library.md)
- [Spec 14 — ratings, reviews and reports](specs/14-ratings-reviews-reports.md)
- [Spec 15 — curated beta readiness](specs/15-curated-beta-readiness.md)
- [Spec 16 — parent learning paths](specs/16-parent-learning-paths.md)
- [Spec 17 — My Plan calendar](specs/17-child-profiles-and-planning.md)
- [Spec 18 — progress and Continue learning](specs/18-progress-and-continue-learning.md)
- [Spec 19 — content updates and plan maintenance](specs/19-content-updates-and-plan-maintenance.md)
- [Spec 20 — community contributions](specs/20-community-contributions.md)

## Plans and research

- [Full roadmap](superpowers/specs/2026-10-28-entrello-product-roadmap.md)
- [Execution record](superpowers/plans/2026-10-28-specs-00-03.md)
- [Parent validation record](research/parent-validation-record.md)
