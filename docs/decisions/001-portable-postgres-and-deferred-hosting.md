# ADR 001 — Portable PostgreSQL foundation; production hosting deferred

Date: 28 October 2026. Status: PostgreSQL and no Supabase are owner decisions; deployment candidates remain provisional.

Use TypeScript/Next.js, standard PostgreSQL via node-postgres and Drizzle migrations. Bundle fonts, package the web application as a standalone container and keep privileged database access server-only. Browser code cannot access the database. Database records and object storage will be separately authorised.

The owner deferred hosting. Spec 03's earlier phrase “select hosting” must not override that instruction. Provide a local PostgreSQL configuration now; choose cloud services before introducing provider-dependent deployment or storage code. No paid resources, public endpoints or cloud credentials are created here.

## Candidates for the later infrastructure decision

| Concern | AWS candidate to evaluate | Portable alternative/decision criteria |
|---|---|---|
| PostgreSQL | RDS for PostgreSQL | Any managed standard PostgreSQL; compare baseline spend, backup/restore, pooling, TLS and operational burden. |
| Object storage | Private S3 API selected in Spec 06; cloud provider deferred | SeaweedFS 4.51 locally. App-mediated short-lived delivery rechecks permissions. Evaluate AWS S3 region, retention, IAM, backups and costs at deployment. |
| Web and worker runtime | Container runtime such as ECS/Fargate | Other managed Node/container hosts; compare idle cost, previews, deployment and Chromium support. |
| Durable jobs | SQS plus worker, or a PostgreSQL-backed queue | Choose at Spec 08/09, accounting for retries, spend bounds and long-running generation. |
| Authentication | Better Auth selected in Spec 05 | PostgreSQL-backed credentials/sessions, verified email and resets; no custom password cryptography. Hosting stays portable. |
| Email | Standard SMTP selected; provider deferred | Encrypted PostgreSQL outbox with retries; Mailpit locally. Evaluate SES/other providers and verify sender-domain delivery before launch. |

RDS supports standard PostgreSQL clients and database backup/restore facilities; S3 is AWS object storage. These are candidates, not a cost or compliance conclusion. Check current versions, regional availability and actual pricing before selection.

Sources checked for this foundation: [AWS RDS PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_PostgreSQL.html), [AWS S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html), [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [Drizzle PostgreSQL](https://orm.drizzle.team/docs/get-started/postgresql-new), [Better Auth installation](https://better-auth.com/docs/installation).
