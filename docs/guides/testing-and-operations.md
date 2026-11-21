# Testing and operations

How to check Entrello, and how to package and look after it. Back to the [README](../../README.md) · [documentation index](../README.md).

- [Checks](#checks)
- [Beta operations](#beta-operations)
- [Container packaging and CI](#container-packaging-and-ci)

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

`npm run check` runs lint, the typecheck and the unit tests. The integration tests use the isolated test database; run `npm run db:migrate` against it (with `MIGRATION_DATABASE_URL` set to `TEST_MIGRATION_DATABASE_URL`) after adding a migration, because the tests do not migrate it themselves.

The browser suite starts the production build on port 3000 when no existing server is running; close an existing dev server to ensure tests use production. Checks cover discovery and navigation, accessibility and the complete sign-up, verification, sign-in, profile, export, reset and deletion journey through real local email. Integration tests exercise PostgreSQL row-level security, frozen revisions, account erasure, reset expiry and replay, session revocation, SMTP-failure privacy and concurrent rate limits. Automated accessibility checks are not a full accessibility audit.

Studio tests also exercise real private S3 upload, read and deletion, two-page editing, image references, stale-save conflicts, lesson duplication, admin in-place edits and admin-only access. Run `npm run storage:cleanup` to reclaim abandoned uploads and process durable physical-deletion jobs; schedule it hourly in deployment. Image uploads accept PNG, JPEG and WebP only and are decoded, metadata-stripped and normalised. All objects remain private; application URLs recheck permissions on every delivery.

`GET /api/health` reports only `{ "status": "ok" }` and is a liveness check, not database readiness. `npm run db:check` performs a real operator-side query with sanitised error output. Development and staging databases are separate from production; never use production credentials for CI.

## Beta operations

`npm run beta:check` checks migrations, row-level security, private storage, age and subject coverage and deployment settings (`-- --render` also renders every PDF). `npm run backup` writes a database dump, every media object and a checksummed manifest to `backups/`; `npm run backup:verify` restores it into a scratch database and compares it. `GET /api/health/ready` checks the database and storage for an uptime monitor. `robots.txt` and page metadata keep search engines out unless `SEARCH_INDEXING=true` in production; `sitemap.xml` lists published lessons and paths.

See also [beta readiness](../operations/beta-readiness.md) and [observability](../operations/observability.md).

## Container packaging and CI

```powershell
docker build -t entrello:local .
docker run --rm -p 127.0.0.1:3001:3000 --name entrello-preview entrello:local
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). The non-root container contains standalone Next.js output. Supply account and database runtime environment variables through your chosen secret management system. Do not bake secrets into an image.

The GitHub Actions workflow runs the unit tests on pull requests and pushes to `main`. It has no deployment credentials and does not deploy. Run the integration and browser tests locally, as described in [Checks](#checks).
