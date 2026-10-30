# Image lesson pages — correction and implementation

The owner's correction replaces the previous block-composition interpretation of Specs 07/08. A lesson has one or two ordered pages; each page is one complete media image, uploaded by an admin now or supplied by future AI generation. Text/activities/design are already in that file. Lesson goals, prerequisites, guidance and answers remain separate metadata. No page orientation controls, text-block builder or separate illustration workflow.

**Implementation decisions:** page payload `{assetId, alt}`; orientation derives from media dimensions; new uploads are `printable_image` assets; lesson_page stores a direct asset FK. Upload/source/licence controls live inside each page slot. Images can be replaced, two pages swapped, and a second page removed with undo. The preview shows the actual page image without overlaid text. Future AI-generated files use this same model; AI generation remains in its roadmap milestone.

**Compatibility:** Legacy page records remain intact. Admins see a replacement notice and upload complete page images; old block data is archived before draft replacement and retained in account export. Approved history stays frozen; copying legacy history creates a private draft requiring complete images before saving. No blank image is invented or old illustration silently treated as a whole page.

- [x] Failing validators/API tests: required page images, one/two page limits, no blocks/orientation payload and exact image pinning.
- [x] Forward SQL migration, direct image references, legacy archive and strict service compatibility.
- [x] Page slots with upload/choose/replace/reorder/remove, actual-image preview, save conflicts and recovery preserved.
- [x] Update tests and product/operations specs; run static, unit, integration, production/browser, visual checks and independent review. Leave preview running.

No Git metadata; continue in the authorised workspace. PostgreSQL/no Supabase, ages 3–13, admin-only authoring and deferred hosting remain fixed.

## Execution evidence

- Validator tests first failed because image-only pages were rejected and legacy blocks accepted. Corrected payload validation passed. Full `npm run check`: lint, route types, TypeScript and 27 unit tests passed.
- Migrations 0009/0010 applied to development and isolated test DBs without changing earlier migrations or deleting user lessons. `npm run test:integration`: all 23 tests passed, including direct page/media links, derived orientation, image-version pinning, frozen copies, archive retention, private delivery, erasure races, auth and RLS.
- Fresh independent read-only review found two material issues. Legacy JSON archival dropped old file references; a regression reproduced deletion, then passed with private archive/media pins, copy pins, cleanup and erasure exclusions. Undo restored an old whole-pages snapshot; the browser regression reproduced lost page1 edits, then passed after retaining/restoring only the removed page2 alongside current edits.
- Full production build passed. `npm run test:e2e -- --workers=1`: all 18 desktop/phone tests passed, including uploads, page order, undo, signed media, no block/orientation controls, exact image IDs on reload, copied revisions, exports, conflicts, draft recovery and axe checks. Parallel local runs encountered transient PostgreSQL connection timeouts; database inspection showed no retained connection pressure, and serialized execution passed. Also removed an existing competing router.refresh immediately after sign-in navigation after its recovery journey reproduced a navigation race. No new browser retry policy was added.
- Initial rebuild hit Windows EBUSY because the previous standalone preview was open; stopped that owned process, rebuilt successfully and restarted the final preview on port3000. Visual screenshots inspected at `artifacts/image-pages/studio-desktop.png` and `studio-mobile.png`.
- Previous block content is compatibility history only, not the editable product model. Archives and archived media are private; they do not grant public image delivery. Source metadata and parent guidance remain separate from the complete page file. AI generation and PDF assembly remain later milestones, now explicitly defined around complete-page images.
