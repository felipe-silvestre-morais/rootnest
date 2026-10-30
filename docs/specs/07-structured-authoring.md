# Spec 07 — Complete image lesson pages

Corrected by the owner on 28 October 2026. This replaces the previous block-composition interpretation.

A lesson has one or two ordered pages. **Each page is one complete image file**, including all its text, activities, headings and design. An admin uploads it now; future AI generation creates the same kind of full-page asset. There is no text-block editor, separate illustration concept, orientation selector or HTML page layout. Orientation follows image dimensions. Metadata (title, summary, goals, prerequisites, parent guidance, answers, age range 3–13, subject/topic and difficulty) remains separate.

Lesson Studio provides a page slot with direct upload, source/rights/licence, a meaningful accessibility description, replacement, selection from earlier uploads, a second-page action and page order swapping. Removing the second page supports undo. Preview displays the actual file without inserting lesson text or decorative overlays. PNG/JPEG/WebP limits, private storage and metadata removal from Spec 06 still apply. New uploads use printable_image; historical illustration assets remain compatible files.

Page payload is `{assetId, alt}`. The database stores a direct ready-media reference and maintains revision asset pinning. Saves commit metadata, ordered pages and references atomically. Reject pages without media, invalid image references, unknown block/orientation payloads, invalid ages and stale edit versions. Parents and moderators cannot author/upload. Approved history stays frozen; changes require a new private draft revision. AI generation, PDF assembly and editorial publication remain their later roadmap milestones.

Earlier block-layout pages are retained as historical data. Show an image-replacement notice rather than rebuilding the old controls. Archive earlier content before replacing a draft, include it in authenticated account exports and preserve legacy history on revision copying. Do not silently treat an old illustration as a complete page or fabricate a blank image. Old development outlines can receive image pages without creating fake files.

Keep the established bright Rootnest palette, typography and responsive editor/preview layout. Use clear native labels, large controls, useful error/loading/success messages, save-conflict recovery and tab-local unsaved draft recovery. Signed delivery rechecks actor/publication permissions; image edits never overwrite another revision's asset. No child accounts/data are collected.

Acceptance: admin uploads two complete pages, previews/replaces/reorders them, saves/reopens and copies exact media references; UI/API offer no block/orientation composition; invalid saves and other-parent access fail; history, legacy content, exports, recovery and desktop/mobile accessibility remain intact.
