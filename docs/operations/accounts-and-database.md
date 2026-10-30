# Accounts and database operations

## Local setup

Node 24 and Docker Desktop are required for the complete account flow.

```powershell
npm ci
npm run db:up
npm run db:setup
npm run db:seed
npm run auth:check
npm run dev
```

The application is at http://127.0.0.1:3000. The local email inbox is at http://127.0.0.1:8025. Register with a test email, then open its confirmation message in that inbox. No external mail delivery occurs. Mailpit/PostgreSQL ports bind to localhost. Mailpit has no persistent volume; don't use it for real correspondence.

`db:setup` is explicitly local/development-only. It applies migrations to rootnest and isolated rootnest_test, creates separate non-superuser/non-bypass runtime logins, grants only necessary privileges and generates a strong secret into ignored `.env.local`. It never publishes fixture content. `db:seed` creates private drafts and paths spanning 3–13 and all seven taxonomy subjects; sample-page presentation stays separate until the catalogue spec.

## Database identity and authorisation

Use `MIGRATION_DATABASE_URL` only for controlled schema changes and operator role changes; the app uses `DATABASE_URL`. Runtime auth has table privileges for the authentication subsystem and read-only app roles. It cannot update app_profile roles or create tables. Content transactions explicitly SET LOCAL ROLE rootnest_content (NOLOGIN, NOBYPASSRLS) and set an actor from a verified server session, or null for public reads. Commit/rollback clears both role and actor. Do not pass form-provided user IDs into this boundary.

SQL migrations are authoritative for checks, composite foreign keys, RLS and triggers. Drizzle definitions provide types/adapters; do not use schema push to replace these protections. Applied migration checksums are verified under an advisory lock; append migrations instead of editing applied files.

Migration execution needs CREATE ROLE permission for the non-login content group. Production infrastructure/operator credentials must be configured separately; the restricted local bootstrap does not provision remote roles. Grant the chosen runtime login the same explicit auth table/profile privileges and membership of rootnest_content, without table ownership, superuser, CREATEROLE or BYPASSRLS. Never run the public app as the migration owner.

Administrators manage taxonomy and moderators/admins review publication. Signup always gets parent role through a database trigger. To explicitly grant an existing account a role, the operator can run `npm run account:role -- EMAIL moderator` (or parent/admin) using migration credentials. Roles are read server-side on every protected request. There is no public promotion endpoint.

## Email outbox

Verification and reset callbacks enqueue encrypted payloads rather than waiting for SMTP. This prevents mail-server failures from changing public known/unknown-account recovery responses. A short response floor also reduces small request-path timing differences. The queue uses AES-256-GCM with a purpose-derived key from BETTER_AUTH_SECRET; recipients and bearer links are not stored in plaintext. Successful or expired delivery clears the payload.

```powershell
npm run auth:deliver
npm run auth:worker
```

The first processes pending messages once; the second polls continuously and should run as a separate supervised worker in production. Local development attempts delivery after the auth transaction commits, so ordinary preview use needs no extra worker. Failed sends retry with bounded exponential delay and fail after six attempts. Messages expire with their tokens. Delivery is at least once: a crash after SMTP acceptance but before acknowledgement can create a duplicate message; token replay protection is provided by the authentication flow.

Better Auth runs signup callbacks inside a user transaction, so a dedicated enqueue pool (maximum two connections per app process, using the same least-privilege credentials) prevents nested acquisition from exhausting the auth pool. Allow for these connections when sizing PostgreSQL capacity. The separate outbox connection cannot use an immediate user FK. The worker checks that the user exists before delivery, defers briefly for uncommitted signup, expires orphaned jobs, and an account-deletion trigger erases associated queued messages. Account deletion cannot recall already delivered messages or an SMTP send already in flight.

Keep the same secret available to web and email worker. Drain pending messages before secret rotation or allow them to expire and have parents request fresh links; do not print message payloads or tokens during operations.

## Production prerequisites (hosting/provider undecided)

- HTTPS APP_URL matching the actual origin; a high-entropy BETTER_AUTH_SECRET with at least 32 characters.
- Standard PostgreSQL with verified TLS, migrations applied and a least-privilege runtime login.
- Remote SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD/SMTP_FROM. Port 465 uses direct TLS; other remote SMTP requires STARTTLS and certificate verification. Configure the real sender domain and authenticate it with the selected provider. `auth:check` checks connectivity without sending a message; it cannot certify inbox placement.
- AUTH_TRUSTED_IP_HEADER set to a single IP header overwritten by the trusted ingress, such as x-real-ip. The application origin must only be reachable through that ingress; strip client-provided forwarded headers. Missing/invalid trusted IP on deployed requests fails closed. No cloud proxy is selected or provisioned here.
- Complete operator/privacy/contribution notices, retention policy and a real external delivery test before setting AUTH_PUBLIC_REGISTRATION=true. Signup is closed by default outside development. Local test evidence does not establish legal compliance or production deliverability.
- Supervised email worker, alerting on failed/delayed queue counts and redaction of verification/reset URLs in access logs, traces and analytics. Never collect form passwords or email bodies in observability systems.

## Retention and account controls

Sessions expire after seven days. Reset links expire after 30 minutes and revoke all existing sessions when used; verification links expire after 24 hours. Password-confirmed deletion removes credentials, sessions, profile, private lesson/path revisions and queued mail. Published material stays structurally intact with anonymous attribution; parent community publication is still disabled pending its later spec and contribution terms.

`npm run auth:prune` removes expired sessions/verifications, rate counters older than a day and old sent/expired email records. Schedule it at least daily with the eventual deployment platform. Rate counters use hashed keys; request bodies, passwords, tokens and raw delivery errors are not logged.

Account export contains only the authenticated parent's profile and authored lesson/path data, with pages, sequencing and metadata. It excludes passwords, sessions, provider secrets and verification/outbox payloads. Basic Library/Plan saving and child data remain future features.

## Verification

`npm run check`, `npm run test:integration`, `npm run build`, then `npm run test:e2e`. Integration tests require the isolated *_test database and real local Mailpit. Browser account tests use unique test emails and delete their own accounts on success. Keep these checks against a disposable development/CI instance, never a production database or real users' inboxes.

The workflow provisions local CI PostgreSQL/Mailpit, runs migrations and verifies the account lifecycle, as well as the public discovery checks. Remote CI still requires this folder to be placed in a Git repository; no remote run or cloud deployment is implied.
