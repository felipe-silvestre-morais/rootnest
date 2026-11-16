# Storage and Lesson Studio

Specs 06–07 extend the portable PostgreSQL app with private S3-compatible images and admin draft authoring. No AWS resources or public publication are created.

## Local setup

```powershell
npm ci
npm run db:up
npm run db:setup
npm run db:seed
npm run storage:check
npm run build
npm run start
```

Compose runs authenticated SeaweedFS 4.51 on localhost:8333 with private `entrello-local` and `entrello-test` buckets in a named volume. Only the S3 port is mapped; filer/admin/master ports are not exposed. Development credentials are in Compose and `.env.example`; never use them remotely. SeaweedFS replaced the initially considered MinIO because the latter's community repository is archived. This local emulator is not a production hosting selection. See the [SeaweedFS quick start](https://github.com/seaweedfs/seaweedfs/blob/master/README.md) and [release history](https://github.com/seaweedfs/seaweedfs/releases).

First create and verify a parent account through the app and local Mailpit inbox. Then grant admin explicitly using the existing operator command:

```powershell
npm run account:role -- YOUR_EMAIL admin
```

Refresh the account page and choose **Open Lesson Studio**, or visit `/admin/lessons`. There is no default administrator/password. Role grants require migration credentials and never happen through public registration. Only admins can author/upload; moderators retain their previous review boundaries. Never expose migration credentials to the web container.

## Authoring

Create a lesson, choose its topic/ages (3–13), add learning goals and upload one or two complete page images. Every page file already contains its text, activities and design. Add source/rights/licence details in its page slot and write a useful page description. Replace a page, reuse a previous upload or swap page order; no block or orientation editor exists. Earlier layout content is preserved in a legacy archive on replacement and included in account export. Parent guidance, prerequisites and answers are separate from learner activities. Save explicitly. Invalid saves leave the form intact; concurrent changes return a conflict rather than overwriting a newer save. Copy unsaved text before reloading a conflict.

Each lesson has one version. Admins edit an approved lesson in place (each change is logged as "Changes since approval"); anyone else, or anyone reworking a rejected or withdrawn lesson, uses **Duplicate as a new lesson** to get a private draft copy. Images referenced by an approved lesson cannot be deleted. `/admin/lessons` finds lessons by search, state, subject, topic, age, type and maker (see Spec 07's update note). Link navigation/page unloading warns about unsaved changes. History navigation retains a tab-local recovery copy: reopen the lesson and choose **Restore unsaved changes** or discard it. Restoration keeps the old edit version and cannot silently overwrite a newer server save. Recovery is scoped by admin/revision and cleared on save, sign-out/deletion or tab closure; disabling browser storage disables recovery, so save before navigating. The preview displays the actual image without extra text. Spec 08 will assemble full-page images into print/PDF output, preserving aspect ratio rather than composing text blocks. Editorial approval/publication comes in Spec 10. Existing public sample discovery is not connected to these private drafts.

## Storage and permissions

The server uses `@aws-sdk/client-s3`. Set `S3_BUCKET`, `S3_REGION`, optional HTTPS `S3_ENDPOINT`, and optional paired static credentials. Omitting endpoint uses AWS S3; omitting static keys uses the SDK credential provider chain (prefer a runtime IAM role). Remote endpoints require HTTPS. Do not change a populated app database's bucket/endpoint without migrating its objects; immutable keys identify data within that configured store.

All objects are private. Never enable anonymous bucket listing/read or publish source keys. On AWS, enable Block Public Access, bucket-owner-enforced object ownership, encryption and least-privilege IAM (`GetObject`, `PutObject`, `DeleteObject` on the app's media prefix; readiness also needs bucket access). Configure storage backups/version-retention/encryption to match the final deletion policy. Do not give the runtime role bucket administration permissions. This work validates the S3 interface locally; AWS IAM/TLS/encryption/backup operations require deployment-specific verification. See [AWS S3 security](https://docs.aws.amazon.com/AmazonS3/latest/userguide/security-best-practices.html) and [SDK S3 client](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/s3/).

`POST /api/media` takes a bounded raw image body with a type and encoded provenance header. PNG/JPEG/WebP only, 8 MiB, 20 million pixels, single-frame. Sharp fully decodes, rotates and re-encodes a metadata-free WebP plus preview. Source EXIF/GPS is discarded, and the uploaded bytes are not kept as a separate object. No SVG/HTML/PDF/audio upload or remote URL fetch exists. The asset's `original` variant means the normalised high-resolution WebP, not the incoming file. Image processing limits follow [Sharp's constructor](https://sharp.pixelplumbing.com/api-constructor/) and [metadata APIs](https://sharp.pixelplumbing.com/api-input/).

`GET /api/media/:id/url?variant=preview|original` returns an application delivery URL valid for at most 60 seconds, HMAC-bound to asset/variant/current verified actor. The file route rechecks current ownership/editorial access or public approved lesson references, so a link never bypasses withdrawal. Original variants are owner/editorial only; anonymous access can serve the preview derivative of approved/public references. No storage keys, credentials or S3 bearer URLs enter browser responses. Use no-store caching; redact signed query strings from production access logs. Already downloaded bytes cannot be recalled.

## Cleanup and deletion

```powershell
npm run storage:cleanup
```

Run hourly as a supervised production maintenance task and alert on queue age/retry counts. Each pass reclaims pending uploads older than one hour and ready but unreferenced images older than seven days, then processes up to 200 deletion jobs. Referenced images are retained. Account deletion removes private authored references, removes unreferenced owned media, and durably queues object deletion. Referenced public history retains anonymous media ownership. Upload holds an asset row lock across bounded storage writes so account erasure/cleanup waits and queues deletion after the last write. The worker deletes both high-resolution and preview objects, retries failed storage deletions with bounded exponential delay, and removes queue records only on success. An upload that fails halfway remains pending, so cleanup can find its partial objects. Never clear the queue to hide failures; fix configuration and rerun until drained. Physical deletion is asynchronous and depends on this scheduled task; the metadata disappears when the deletion transaction completes. Bucket versions/backups follow the deployment retention policy.

`npm run test:integration` uses isolated PostgreSQL and `entrello-test`; tests never use a production store. `npm run test:e2e` uses local app storage, creates transient accounts, verifies mail and grants temporary admin via the operator CLI. Run against the built local app, not a remote deployment. Browser tests include editor/upload/revision/stale-save and accessibility journeys; passing automated checks does not replace parent usability testing or a full accessibility audit.

## Rendered lessons and watermark (Spec 08)

Previews, page images, lesson PDFs and parent guides are rendered on request and stored privately as `renders/<revision>/<random>.(pdf|png|webp)`, one current object per revision and kind (`lesson_render`). A changed page, guide text, watermark address or renderer version produces a new object; the previous one and any render of a deleted revision become `media_deletion` jobs handled by the same hourly `npm run storage:cleanup`. Objects are reserved as delayed deletion jobs before writing, so an interrupted render is reclaimed after an hour.

Set `SITE_ADDRESS` (bare host, e.g. `entrello.app`) in each deployed environment; it is printed on every sheet. Changing it re-renders on next request. New renders are limited to 60 per hour per account or trusted client IP, and to two concurrent renders per web process; Studio previews to 300 per hour per admin. Rendering needs `assets/render/fonts` beside the server (copied into the standalone build) and no system fonts or browser.

## AI pilot operations (Spec 09)

Run one worker process: `npm run ai:worker -- --watch` (or without `--watch` to drain the queue once). It claims one request at a time; a request left running by a stopped worker is reclaimed after 15 minutes, and any call it left unsettled is recorded as uncertain at its estimated cost. **Pause pilot** on `/admin/ai` stops new provider calls at the next stage; `AI_PILOT_ENABLED=false` switches the pilot off entirely. Generated page images are ordinary private `origin: ai` media; images from blocked or failed requests are unreferenced and reclaimed by `storage:cleanup` after seven days. Reconcile traced costs (`/api/admin/ai/export?kind=attempts`) with the provider's usage dashboard, especially rows marked `estimated` or `uncertain`, and update `AI_PRICING_JSON` when prices change.
