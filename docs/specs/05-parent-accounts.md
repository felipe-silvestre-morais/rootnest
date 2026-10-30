# Spec 05 — Parent authentication and account lifecycle

Owner authorised implementation on 28 October 2026. Use Better Auth with PostgreSQL-backed credentials/sessions and SMTP delivery. Production hosting/email provider remain deferred; Mailpit is a local-only inbox.

## Journeys

Parents can register with a display name, email and password, verify email, sign in/out, request a reset, set a new password, update their display name, download their account data and delete their account after password confirmation. Passwords are hashed by the established authentication library, not custom cryptography. Verified email is required for access to the account area. Authentication pages use the current bright, approachable visual system and plain error/recovery guidance.

The account page is protected. A moderator/admin-only server boundary demonstrates role checks without exposing unfinished moderation screens. Public sample discovery stays accessible without an account. Library/Plan remain honest future-feature states, updated to stop implying accounts are unavailable.

## Security and privacy

- HTTP-only database-backed sessions; secure cookies on HTTPS/deployed environments, SameSite protection, explicit trusted origin, 7-day expiration and short freshness for sensitive actions. No session secrets or password hashes in client code or exports.
- Rate-limit authentication with persistent atomic counters and stricter hashed-email limits for credential/reset requests. Production proxy/IP handling must be configured at deployment; arbitrary forwarded headers are not considered trustworthy.
- Unknown-account reset/resend responses are generic. Show clear guidance for invalid credentials and unverified email without exposing internal failures. Bound request size and validate names/password lengths server-side.
- Password reset expires, is single-use and revokes existing sessions. Account deletion requires the current password even for a fresh session; the generic library deletion endpoint is not publicly exposed.
- Export is authenticated, uncached and limited to the parent's own profile/authored content. Exclude credentials, session tokens and verification tokens.
- Deletion removes account, credentials, sessions, private authored content and private profile information. Public fixture/curated materials can retain anonymous attribution; parent community publishing is not enabled until contribution terms exist.
- Never log email tokens, SMTP secrets or raw auth bodies. Reset/verification URLs must be redacted from production access logs. Error messages shown to parents must not include database or SMTP errors.

## Email and operational boundary

Registration and recovery use real SMTP messages. Local Mailpit captures them; no external recipients are contacted during development/testing. Production requires a configured SMTP sender, TLS, domain authentication and a privacy/operator notice before public registration is enabled. A readiness command checks configuration and SMTP connectivity without sending a message. A local test cannot certify real inbox placement or replace deployment-specific delivery verification.

Verification/recovery mail uses an encrypted PostgreSQL outbox with a separate enqueue connection pool, expiry and bounded delivery retries. SMTP delivery runs outside the authentication response so outages preserve generic recovery responses. Production runs a supervised delivery worker and monitors delayed/failed jobs.

## Acceptance

Run real database migration/constraint/isolation tests and a complete browser flow through local captured mail: signup, blocked unverified sign-in, verification, sign-in, profile update, protected routes, reset, revoked old sessions, export and confirmed deletion. Test invalid/reused/expired tokens, wrong-password deletion, cross-origin writes, role injection and concurrent rate limiting. Run accessibility checks on the auth pages as well as existing navigation.
