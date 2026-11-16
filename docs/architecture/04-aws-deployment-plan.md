# 4. AWS hosting and deployment plan

**Status:** proposal. [ADR 001](../decisions/001-portable-postgres-and-deferred-hosting.md) deferred hosting and listed AWS candidates. This page turns those candidates into a concrete plan that the owner can accept, change or reject. Nothing here has been created yet, and no AWS account, credentials or paid resources exist for Entrello.

Check current AWS prices and regional availability with the [AWS Pricing Calculator](https://calculator.aws/) before you commit. This plan names services and sizes, not costs.

## 4.1 What has to run

From [1. System architecture](01-system-architecture.md):

| Part | Shape | AWS home |
|---|---|---|
| Web app | Stateless Node 24 container on port 3000, CPU and memory heavy while rendering | **ECS on Fargate** service behind an **Application Load Balancer**, fronted by **CloudFront** |
| AI worker | One long-running process that polls the database | **ECS Fargate** service, 1 task |
| Email worker | One long-running process that polls the database | **ECS Fargate** service, 1 task |
| Hourly and daily jobs | Short commands (`storage:cleanup`, `auth:prune`, backup checks) | **EventBridge Scheduler** → ECS RunTask |
| Migrations | One-off command before each release | ECS RunTask from the deploy pipeline |
| PostgreSQL 17 | Needs RLS, `pg_trgm`, TLS `verify-full` | **Amazon RDS for PostgreSQL**, Multi-AZ in production |
| Object storage | One private bucket, reached only by the app | **Amazon S3**, Block Public Access, reached through the task's IAM role |
| Account email | SMTP with TLS | **Amazon SES** SMTP interface |
| Secrets | Database URLs, auth secret, API keys, SMTP credentials | **AWS Secrets Manager** |
| Outbound APIs | OpenAI (worker; web for read-aloud over a Realtime WebSocket) | Through a **NAT gateway** |

## 4.2 Target architecture

```mermaid
flowchart TB
  U[Parents and staff] --> R53[Route 53<br/>entrello domain]
  R53 --> CF[CloudFront<br/>+ AWS WAF<br/>caches /_next/static only]
  CF -- "HTTPS, secret origin header" --> ALB[Application Load Balancer<br/>public subnets, ACM cert]

  subgraph VPC["VPC, 2 Availability Zones"]
    ALB --> WEB[ECS service: web<br/>2+ Fargate tasks<br/>private subnets]
    AIW[ECS service: ai-worker<br/>1 task]
    EMW[ECS service: email-worker<br/>1 task]
    JOB[Scheduled ECS tasks<br/>cleanup, prune, checks]
    MIG[Migration task<br/>per release]
    RDS[(RDS PostgreSQL 17<br/>Multi-AZ, encrypted)]
    WEB & AIW & EMW & JOB & MIG --> RDS
    NAT[NAT gateway]
    VPCE[VPC endpoints<br/>S3 gateway, ECR, Logs, Secrets]
  end

  WEB & AIW & JOB --> VPCE --> S3[(S3 bucket<br/>private, versioned, SSE)]
  AIW --> NAT --> OAI[OpenAI API]
  WEB --> NAT --> OAIV[OpenAI Realtime API]
  EMW --> SES[Amazon SES SMTP]
  WEB & AIW & EMW --> SM[Secrets Manager]
  WEB & AIW & EMW & JOB --> CW[CloudWatch Logs<br/>and alarms]
  ECR[ECR: web and tools images] -.-> WEB & AIW & EMW & JOB & MIG
```

**Region.** The site is written in British English. `eu-west-1` (Ireland) or `eu-west-2` (London) keeps family data in the EU or UK, which matters for GDPR. This is the owner's decision. CloudFront's certificate must be issued in `us-east-1`. The ALB's certificate is issued in the chosen region.

**Accounts.** Use AWS Organizations with separate **staging** and **production** accounts, so a staging mistake can't reach family data. CI never holds production database credentials.

## 4.3 Changes needed in the code first

Steps 1–4 are small, but deployment depends on them. Do them as one PR before you create the infrastructure.

1. **A tools image.** The current `Dockerfile` ships only `.next/standalone`, so the workers, migrations and jobs (`scripts/*.ts`, run with `tsx`) aren't in it. Add a second build target, for example `FROM node:24-alpine AS tools`, with the dependencies, `src/`, `scripts/`, `migrations/`, `assets/`, `tsconfig.json` and `package.json`. Its command is `node --import tsx scripts/<name>.ts`. Build both images from the same commit and tag both with the git SHA.
2. **RDS certificate authority.** Deployed databases need `DATABASE_SSL_MODE=verify-full`. Download the [RDS global CA bundle](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html) into both images (for example `/app/certs/rds-global-bundle.pem`) and set `DATABASE_CA_FILE` to it.
3. **A runtime database role.** `npm run db:setup` creates `entrello_runtime` locally only. Add a one-off bootstrap script (or a documented SQL step) for RDS:
   - create the owner role that runs migrations;
   - create a `entrello_runtime` login with `NOSUPERUSER NOBYPASSRLS NOINHERIT`;
   - `GRANT entrello_content TO entrello_runtime`;
   - store both passwords in Secrets Manager.
4. **A trusted client IP.** In deployed environments the app refuses to start without `AUTH_TRUSTED_IP_HEADER`, which rate limits for sign-in and renders depend on. Behind CloudFront:
   - add a **CloudFront Function** (viewer request) that overwrites a header such as `x-real-ip` with `event.viewer.ip`, so a client cannot fake it;
   - set `AUTH_TRUSTED_IP_HEADER=x-real-ip`;
   - make the ALB accept only CloudFront, using the CloudFront managed prefix list and a secret origin header checked by an ALB listener rule.
5. **S3 without static keys.** No change is needed. `src/config/storage.ts` already accepts a bucket with no endpoint and no keys, and the AWS SDK then uses the task's IAM role. Leave `S3_ENDPOINT`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` unset in AWS.

## 4.4 Component details

### Web app (ECS service `web`)

- **Image:** the existing `Dockerfile` runner stage, which is non-root, has a health check, and starts with `CMD node server.js`.
- **Size:**
  - Start with **1 vCPU / 2 GB** per task. Rendering with Sharp is limited to 2 renders per process and is memory heavy.
  - Run **2 tasks** in production, one per AZ, and auto scale on CPU (target about 60%) up to 6.
  - Staging uses 1 task.
- **ALB target group:** the health check is `GET /api/health`, which is liveness only. Use `/api/health/ready`, which checks the database and storage, for a Route 53 or CloudWatch Synthetics monitor instead. That way a short database blip doesn't take every task out of service.
- **Rollouts:** rolling deployment with the ECS deployment circuit breaker and automatic rollback.
- **CloudFront:** cache only `/_next/static/*` (the files are immutable and fingerprinted). Every other path, including `/api/media/*` and lesson files, goes to the origin uncached, because each response depends on the viewer and sends `private, no-store`.
- **Database connections:** each task uses a pool of 8, plus 2 for auth. Six web tasks and the workers stay well under a small RDS instance's limit. Add RDS Proxy only if connection counts become a problem.

### AI worker (ECS service `ai-worker`)

- **Image and size:** tools image, command `scripts/ai-worker.ts --watch`, **0.5 vCPU / 1 GB** (Sharp converts page images), **1 task**.
- **More tasks:** a second task is safe, because requests are claimed with `SKIP LOCKED` and spending is serialised by a database lock. It only speeds up a long queue.
- **Shutdown:** SIGTERM is handled, and the worker finishes its loop. A request interrupted mid-call is picked up again after its 15-minute lock and resumes from its checkpoint, so set the ECS stop timeout to the maximum (120 s) to reduce `uncertain` calls.
- **Network:** needs outbound HTTPS to `api.openai.com` through NAT.
- **Settings:** `AI_PILOT_ENABLED`, `AI_PROVIDER=openai`, and `OPENAI_API_KEY` from Secrets Manager. Budgets, model defaults and image quality are plain environment variables, and the Models tab overrides the models at runtime.

### Email worker (ECS service `email-worker`)

- **Image and size:** tools image, command `scripts/deliver-email.ts --watch`, **0.25 vCPU / 0.5 GB**, 1 task.
- **SES:** verify the domain in SES with DKIM, publish SPF and DMARC records, and request production access (out of the sandbox) before launch.
- **Settings:** `SMTP_HOST` is the regional SES SMTP endpoint, port 587 (STARTTLS). `SMTP_USER` and `SMTP_PASSWORD` are SES SMTP credentials kept in Secrets Manager. `SMTP_FROM` uses the verified domain.

### Scheduled jobs (EventBridge Scheduler → ECS RunTask, tools image)

| Job | Schedule | Why |
|---|---|---|
| `scripts/cleanup-media.ts` | Hourly | Delete abandoned uploads and process `media_deletion` |
| `scripts/prune-auth.ts` | Daily | Remove expired sessions, tokens and old outbox rows |
| `scripts/restore-drill.ts` (`backup:verify`) | Monthly, staging copy | Prove a backup restores |
| `scripts/beta-check.ts` | After each deploy | Migrations, RLS, private storage and settings |

Each job's logs go to CloudWatch. Alarm on a failed task (an EventBridge rule on ECS task state with a non-zero exit code).

### Database (RDS for PostgreSQL 17)

- **Instance:**
  - Production: Multi-AZ, a Graviton burstable or general-purpose class (start small and watch CPU and memory), gp3 storage with autoscaling, encryption at rest, private subnets only, and no public access.
  - Staging: Single-AZ, smallest class.
- **Parameter group:** `rds.force_ssl=1`.
- **Extensions:** migration 0043 runs `CREATE EXTENSION IF NOT EXISTS pg_trgm`, which RDS supports but only for a user with `rds_superuser`. Create the extension during the bootstrap step (§4.3, step 3) as the master user, so the migration's `IF NOT EXISTS` is then a no-op. `gen_random_uuid()` is built into PostgreSQL 13 and later.
- **Backups:**
  - Automated backups with point-in-time recovery: 14–35 days in production.
  - **AWS Backup** plan with a copy to a second region.
  - `npm run backup` is still useful as a portable, provider-independent export, run monthly by a scheduled task.
- **Roles:** the RDS master user is used only to bootstrap (§4.3, step 3). The app uses `entrello_runtime`, and migrations use the owner role. These are two different secrets.

### Storage (S3)

- **Bucket:** one bucket per environment, such as `entrello-prod-media`.
  - Block Public Access on, Object Ownership "bucket owner enforced", and default encryption (SSE-S3, or SSE-KMS with a customer key).
  - Versioning on.
- **Lifecycle:**
  - Expire noncurrent versions after 30 days.
  - Abort incomplete multipart uploads after 1 day.
  - `renders/` objects can always be rebuilt, so they need no backup copy.
- **Bucket policy:** allow only the task role. Deny non-TLS requests (`aws:SecureTransport`).
- **Network:** an S3 **gateway endpoint** in the VPC, so storage traffic doesn't pay for NAT.

### Networking

- **Subnets:** a VPC over 2 AZs. Public subnets hold the ALB and NAT. Private subnets hold the tasks and RDS.
- **NAT:** one NAT gateway in staging, and one per AZ in production for resilience.
- **Endpoints:** interface endpoints for ECR (api and dkr), CloudWatch Logs and Secrets Manager. They keep image pulls and secrets off the NAT.
- **Security groups:**
  - ALB: 443 from the CloudFront prefix list.
  - Web tasks: 3000 from the ALB only.
  - RDS: 5432 from the task security groups only.

## 4.5 Configuration in AWS

| Variable | Production value or source |
|---|---|
| `APP_ENV` | `production` (staging: `staging`) |
| `APP_URL`, `SITE_ADDRESS` | `https://<domain>`, `<domain>` |
| `DATABASE_URL` | Secret: `entrello_runtime` connection to the RDS endpoint |
| `MIGRATION_DATABASE_URL` | Secret, given **only** to the migration task |
| `DATABASE_SSL_MODE`, `DATABASE_CA_FILE` | `verify-full`, `/app/certs/rds-global-bundle.pem` |
| `BETTER_AUTH_SECRET` | Secret, 32+ random bytes. It also signs media links |
| `AUTH_TRUSTED_IP_HEADER` | `x-real-ip` (set by the CloudFront Function) |
| `AUTH_PUBLIC_REGISTRATION` | `false` until launch |
| `SEARCH_INDEXING` | `true` in production only |
| `S3_REGION`, `S3_BUCKET` | Region and bucket name, with no endpoint or keys |
| `SMTP_*` | SES endpoint, port 587, credentials secret |
| `AI_*`, `OPENAI_API_KEY` | Environment variables, plus the key secret (AI worker only) |
| `VOICE_PROVIDER`, `VOICE_MODEL`, `VOICE_NAME`, `VOICE_STYLE` | Environment variables; the web task also needs the `OPENAI_API_KEY` secret |

Give each service only the secrets it uses. The web app doesn't need `OPENAI_API_KEY`, and only the migration task gets `MIGRATION_DATABASE_URL`.

## 4.6 Release pipeline

```mermaid
flowchart LR
  PR[Pull request] --> T[GitHub Actions:<br/>lint, typecheck, unit tests,<br/>integration tests on a service Postgres]
  T --> M[Merge to main]
  M --> B[Build web + tools images<br/>tag = git SHA, push to ECR<br/>scan on push]
  B --> SM[Staging: run migration task,<br/>wait for success]
  SM --> SD[Staging: update services<br/>web, ai-worker, email-worker]
  SD --> SC[Smoke: /api/health/ready,<br/>beta-check, Playwright smoke]
  SC --> AP{Manual approval<br/>GitHub environment}
  AP --> PM[Production: migration task]
  PM --> PD[Production: update services,<br/>circuit breaker rollback]
  PD --> PS[Smoke checks, alarms quiet]
```

- **Credentials:** GitHub Actions assumes an AWS role through **OIDC**, so no long-lived AWS keys are stored in GitHub. There is one role per environment, and production's role can only be assumed from the `production` GitHub environment.
- **Migrations run before the new code.** Old tasks keep running during a rolling deploy, so every migration must keep working with the previous release (expand first, contract in a later release). The runner refuses edited migrations, which protects production.
- **Rollback** means redeploying the previous image tag. Migrations aren't rolled back automatically; write a forward fix instead.
- **Today's CI** runs unit tests only. Add the integration suite with a PostgreSQL service container, because it covers RLS and editorial triggers, the parts most likely to break production.

## 4.7 Security checklist

- WAF on CloudFront: AWS managed common rules, known bad inputs, and a rate-based rule on `/api/auth/*`.
- TLS everywhere: ACM certificates on CloudFront and the ALB, `verify-full` to RDS, HTTPS to S3 and SES.
- IAM least privilege:
  - The task role may only `s3:GetObject`, `PutObject`, `DeleteObject` and `ListBucket` on its bucket.
  - The execution role may only read the named secrets and pull from ECR.
- No SSH or bastion. Use ECS Exec, gated by IAM and logged, for rare operator tasks such as `account:role`.
- CloudTrail in every account, GuardDuty, AWS Config, and Security Hub foundational checks.
- Rotate secrets: database passwords through Secrets Manager rotation. Rotating `BETTER_AUTH_SECRET` signs everyone out and invalidates media links that are less than 60 seconds old, so plan it.
- Backups and logs hold personal data. Encrypt them, restrict who can read them, and set retention: logs 30–90 days.

## 4.8 Monitoring and alarms

| Signal | Alarm when |
|---|---|
| ALB 5xx rate and target health | 5xx above 1% for 5 minutes, or fewer than 1 healthy target |
| `/api/health/ready` synthetic check | 2 failures in a row |
| ECS CPU and memory (web) | Above 85% for 10 minutes |
| ECS running task count (each worker) | Below 1 |
| RDS CPU, free storage, connections, replica lag | Thresholds per instance class |
| Scheduled task exit code | Non-zero |
| AI queue | A request `queued` for over 10 minutes (from a small scheduled query that publishes a CloudWatch metric) |
| Email outbox | Any `failed` rows in the last hour |
| AWS spend | AWS Budgets alert at 80% and 100% of the monthly plan |

OpenAI spending is capped by the app's own monthly and per-request budgets (§3.8 of the AI doc), not by AWS.

## 4.9 Infrastructure as code

Define everything in **AWS CDK (TypeScript)**, in an `infra/` folder of this repository. It uses the same language as the app and gives typed constructs for ECS and RDS. Terraform is a reasonable alternative if the team already uses it. Suggested stacks:

1. `network`: VPC, subnets, NAT, endpoints
2. `data`: RDS, S3 bucket, AWS Backup plan
3. `secrets`: Secrets Manager entries (values set by an operator, never in code)
4. `app`: ECR repositories, ECS cluster, services, task definitions, ALB, scheduled tasks
5. `edge`: CloudFront, WAF, CloudFront Function, Route 53 records, ACM certificates
6. `ci`: GitHub OIDC provider and deploy roles

## 4.10 Rollout plan

| Phase | Work | Done when |
|---|---|---|
| 0. Decide | Owner confirms AWS, region, domain and budget. Update ADR 001 | A decision record is merged |
| 1. Prepare code | §4.3 changes: tools image, CA bundle, DB bootstrap, trusted IP | Images build, and both run locally against Compose |
| 2. Staging | CDK stacks in the staging account, SES sandbox, seed catalogue | A full sign-up, lesson, print, path and AI run works on staging |
| 3. Pipeline | GitHub OIDC, build, migrate and deploy workflow, integration tests in CI | A merge to `main` deploys staging without manual steps |
| 4. Production | Production stacks, SES production access, DNS, WAF, alarms, backups and a restore test | Restore drill passes, alarms tested, `beta-check` clean |
| 5. Launch | Turn on `SEARCH_INDEXING`, then `AUTH_PUBLIC_REGISTRATION` when the operator, privacy and email steps are ready | First families invited |

## 4.11 Open decisions

- Region (`eu-west-1` or `eu-west-2`) and the production domain.
- Whether the AI pilot runs in production at launch, or only in staging, with drafts moved over by export. The simplest choice is to run it in production with a low budget, since its output is private until reviewed.
- RDS instance classes after a load test on staging (rendering bursts are the heaviest work).
- Whether to keep `npm run backup` in addition to RDS and AWS Backup snapshots.
- Moving the AI worker to an event-driven model (SQS, or a database notification plus scale-to-zero) if idle cost matters more than simplicity. Polling every 3 seconds on one small task is the simplest correct start.
