# Entrello: product assessment, architecture, and sequential specification roadmap

Date: 28 October 2026. Status (5 November 2026): Specs 00–20 implemented locally. Of 21–28, Spec 28 (lesson audio) is mostly built, 21 and 27 are partly done, and 22–26 have not started; see "Status of Specs 21–28" at the end. The AI pilot has run only on the fake provider, so the real-provider quality and cost evaluation is still pending. External parent validation and production hosting also remain pending.

## Scope and source

This assessment reads `product-overall-idea.MD.txt` as the product concept to evaluate, rather than as instructions to execute. It covers the complete parent-led educational web app described there, including catalogue, printable lessons, paths, libraries, curricula, progress, community, AI, and subscriptions.

The numbered entries below are specification briefs: titles and short scope descriptions, deliberately not detailed implementation plans. Expand and implement one at a time. Recommendations are architectural judgments except for these explicit owner decisions:

- **Ages 3–13 are the product audience from the MVP onward**, across the catalogue, learning paths, UX, personalisation and AI. Do not narrow the initial audience to ages 6–9 or defer either end of the range.
- **PostgreSQL is the database; Supabase is excluded.** Database, application, authentication, storage and worker hosting/providers remain undecided. Consider conventional AWS infrastructure during architecture selection.
- **A lesson may also have optional AI-generated audio to help the parent teach it.** Audio implementation is post-MVP, but the content and asset model must accommodate it from the outset.

Working assumptions: parent-operated accounts; no child sign-in or child-facing chat; English and A4 first; EU-hosted core data where practical, without claiming all processing stays in the EU. Launch market, currency, editorial curriculum and subscription pricing remain owner decisions for Spec 01. Plan a coherent initial catalogue across ages 3–13; subject selection and content volume must support that full range rather than reduce it.

## Assessment

The concept is technically feasible and has a coherent core journey: choose an age and interest, find a useful short lesson, print it, teach together, and see what comes next. Keeping classification separate from sequencing is the right foundation. Reusable lessons and optional paths accommodate both a quick activity and longer learning plans.

The strongest positioning is **parent-led learning made easy**, with ready-to-use materials and a clear next step. AI supports this promise, but generating worksheets alone is weak differentiation. Twinkl already offers parent-focused curated activities and printables, demonstrating an existing category and serious competition; this does not prove demand for this particular product or willingness to pay. [Twinkl family collections](https://www.twinkl.co.uk/campaign/parent-curated-resources)

Recommendations:

- Validate with 8–12 parents using real printed examples. Observe discovery, printing and teaching, then repeat use over several weeks. Ask what they currently use and pay for. Measure successful first download, reported use with a child, repeat weekly use, and willingness to buy AI customisation. Interviews and download counts alone do not establish product-market fit.
- Begin with complete, high-quality lesson sequences covering the full 3–13 range. Use developmentally appropriate bands such as 3–5, 6–9 and 10–13 for planning and browsing, without treating them as separate launch phases. Set seed volume after a coverage review; reduce initial subject breadth if necessary rather than excluding ages.
- Add explicit prerequisites, estimated activity time, preparation/materials, parent guidance and answers. Age is a useful recommendation, not a reliable measure of a child's reading level or mastery.
- Preserve the one-to-two-page A4 limit for the child's printable lesson. Keep parent guidance and answer keys online, with a clearly separate optional download. From the MVP, activities for ages 3–5 include play, conversation and hands-on tasks; older age groups receive appropriately challenging activities. Optional AI audio is an additional format after the MVP.
- Start with curated public content. Run an admin-only AI pilot early to test correctness, printable layouts, latency and actual cost; release parent AI only after quality and cost controls work. Expand community publication only when there is moderation capacity.
- Keep the free catalogue useful. Basic child planning and completion tracking should remain simple; premium value should centre on controlled AI generation and advanced adaptation. Test this business-model adjustment instead of assuming parents will pay to organise free worksheets.
- Do not equate completed lessons with measured learning, automated safety checks with educational review, or references produced by a model with verified sources.

The main risks are educational trust, parent retention, content production effort, printing friction, moderation capacity and AI unit economics. All require evidence beyond a technical implementation.

## Chosen technology direction

Use a modular monolith: one web application and one background task codebase in the same repository, with explicit feature boundaries. Avoid microservices and a second backend language initially.

| Concern | Recommendation | Reason |
|---|---|---|
| Language and runtime | TypeScript, Node.js current supported LTS at implementation time | Shared types across interface, server and jobs; no Python service needed for this scope. |
| Web application | Next.js App Router and React | Public discoverable catalogue pages and authenticated parent/admin flows in one application. |
| UI | Tailwind CSS, accessible shadcn/ui components, custom visual tokens | A practical component foundation with a deliberate parent-friendly identity. |
| Database | PostgreSQL; hosting to be selected later, considering AWS database infrastructure | Strong relational constraints, transactions, JSONB for bounded lesson metadata; direct references for complete image pages and native full-text search. |
| Database access | Server-side PostgreSQL access with versioned migrations; library/ORM selected in the foundation spec | Keep schema and constraints portable, with explicit ownership checks and least-privilege database access. |
| Authentication | Provider/library to be selected in the architecture spec | Verified parent accounts and recovery without tying identity to a database hosting vendor. |
| Media and downloads | Object storage; provider to be selected later, considering AWS S3 | Store complete page-image files, previews, PDFs and future audio as objects; keep keys and metadata in PostgreSQL. |
| AI | OpenAI text generation with Structured Outputs, plus image generation through a server-side provider adapter | Bounded lesson metadata and complete page-image generation; model IDs remain configurable and selected using a representative quality/cost evaluation. |
| Durable jobs | Background worker and queue; deployment/provider to be selected later | Background generation and PDF work, bounded retries, concurrency limits and visible job status; future audio uses the same job conventions. |
| PDF pipeline | Worker assembles complete page images into A4/PDF output | Preserve each file, aspect ratio and ordered page count; accessibility/transcripts require separate metadata rather than claiming image text is selectable. |
| Search | PostgreSQL full-text search and indexed filters | Sufficient initial catalogue search without another search service or vector database. |
| Billing | Stripe Checkout, Billing and customer portal | Hosted purchase and subscription management, with verified webhooks driving entitlements. |
| Hosting | Deferred; assess a conventional AWS deployment alongside alternatives | Select database, web, storage and workers together based on cost, operations and regional requirements. |
| Verification | Vitest, Playwright end-to-end flows, database/authorization integration checks | Cover permissions, print output, versioning, quota concurrency and billing failures. |
| Operations | Structured logs and Sentry, minimal first-party product events | Detect failures and measure the parent journey while excluding prompts and child data from analytics. |

Pin supported stable dependency versions in the project foundation spec; do not pin future build work to guessed version numbers here. Select infrastructure before provider-dependent setup. Verify hosting costs, region options, production authentication email delivery and worker Chromium support during setup and the early pilot. Authentication, email, object access and jobs must use explicit interfaces rather than vendor-specific database assumptions.

Use private object storage and expiring authorised URLs for private drafts; expose only explicitly published derivatives. Public sharing never changes access to original private files implicitly. Check ownership in server-side services before granting object access; database policies do not automatically secure a separate storage service. The choice of object storage, including AWS S3, remains open.

Review the selected vendors' regional processing, support access and content delivery before making residency commitments. Choosing an EU database region alone does not establish where every application data flow is processed.

Relevant technical references: [Next.js](https://nextjs.org/docs/app/getting-started), [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks). Research and compare infrastructure candidates when that decision is scheduled; none is selected by this roadmap.

## AI, printable content and future audio architecture

Flow: parent/admin request → validate and moderate input → reserve allowance → enqueue job → generate lesson metadata → validate educational fields and content limits → generate complete page images → check page files and content → assemble images into PDF → verify output → save private draft → settle allowance → notify within the app. An admin pilot uses the same pipeline with admin budgets before parent entitlements are available.

Generate bounded lesson metadata, objectives, guidance, answers and full-page generation prompts as schema-constrained data. The page image contains its text, activities and design; do not reconstruct it with a block/template editor or execute model-produced HTML, JavaScript or remote URLs. Schema compliance improves structure but does not establish factual accuracy. Refusals and incomplete outputs need explicit handling. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)

Owner correction: generate one complete raster image per lesson page, or accept the admin's complete uploaded file. Review educational text, labels, figures and legibility as part of page quality checks. Corrections replace or regenerate the whole page file; accessibility descriptions/transcripts are separate metadata. OpenAI image generation limitations inform review and evaluation rather than changing the owner's page model. [OpenAI image generation](https://developers.openai.com/api/docs/guides/image-generation)

The authoritative learner-facing page is the complete media image, pinned to its lesson revision. Bounded metadata, accessibility descriptions, source/rights and answer guidance are stored alongside it. Thumbnails and PDFs are derived from those image files; replacing a page creates a new asset/revision rather than mutating existing public history.

Persist each completed pipeline stage so retries can reuse results. Job idempotency does not guarantee an external AI provider never charged for an ambiguous timed-out request: record provider request IDs, cap retry spend and reconcile uncertain outcomes. Reserve and settle quota transactionally; release failed user allowance according to the published policy while still recording real provider costs. Set per-user and global concurrency/spend limits and a generation kill switch.

Private AI drafts are labelled as unreviewed and require parent review before use. Public publication always requires human editorial approval of the exact revision, including factual references, age suitability, image/diagram correctness and printing quality. Moderation is necessary but cannot replace those checks.

### Optional lesson audio: post-MVP

A Lesson is the educational unit, with a printable image/PDF representation and, optionally later, an AI-generated audio lesson that helps the parent teach the same material. Audio belongs to the existing lesson rather than creating a separate lesson or learning-path item. Its presence is optional and never a publication requirement for MVP lessons.

Reserve a typed lesson-revision asset role for audio now. When audio is implemented, introduce LessonAudio records linked to the exact LessonRevision, with a teaching script/transcript, language, voice/model configuration, generation/review state and a MediaAsset reference. A revision may have zero or multiple audio variants; do not constrain it to one file forever. The audio asset records duration and codec rather than image-only dimensions.

Generate audio from an approved or parent-accepted teaching script grounded in that lesson revision. Editing printable content does not silently update existing audio: flag it as belonging to the older revision and offer regeneration. Audio may be approved or withdrawn independently without replacing the lesson identity. Plan for playback, transcripts, authorised delivery, object retention and audio-specific cost accounting when the post-MVP feature is specified; do not build speech generation or a player in the MVP.

## Revised entities and relationships

Keep the original core entities, but make these changes before detailed schema design:

| Entity/group | Relationship and rule |
|---|---|
| User and profile | Auth identity links to an app profile. Roles are parent, moderator or administrator; platform-curated status is separate from whether content originated from AI or a human. |
| Subject → Topic | Each Topic belongs to one Subject. A Lesson has one primary Topic, with optional secondary Topic associations later for cross-subject discovery. |
| Lesson → LessonRevision → LessonPage | Lesson is the durable identity; each revision contains versioned metadata, structured content and one or two ordered pages. Published revisions are immutable. New work creates a draft revision. |
| LearningPath → LearningPathRevision → LearningPathItem | A path has one primary Subject but may reuse lessons from other subjects. Each revision's ordered items reference exact LessonRevisions; enforce unique positions. Disallow repeating the same lesson within one path revision initially. |
| MediaAsset and revision asset links | Assets record object key, MIME type, size, checksum, owner, origin, rights/provenance and access state, plus type-specific metadata such as image dimensions or audio duration/codec. Revision links specify illustration, printable image, preview, PDF or future audio; a single content-file field is insufficient. |
| LessonRevision → LessonAudio (post-MVP) | Optional audio variants link to the exact lesson revision and reference an audio MediaAsset plus script/transcript, language, voice/model and independent generation/review state. Establish extensibility now; add the audio-specific tables and feature when implemented. |
| Publication and moderation records | Visibility and revision workflow are separate: private/public visibility; draft, pending, approved, rejected and withdrawn review states. Public visibility requires an approved revision and publishable assets/dependencies. Record reviewer, reason and audit history. |
| SavedLesson and SavedPath | Separate typed bookmark tables with unique user/content pairs. These track durable content identities, not frozen learning assignments. Avoid a target-type/string-ID pair that cannot enforce foreign keys. |
| LessonReview and PathReview | Separate typed review tables, one review per author per resource, rating constrained to 1–5; record the reviewed revision as context. Moderate comments, prevent self-reviews and show counts with averages. |
| ChildProfile | Belongs to one parent initially; nickname plus parent-maintained age band is sufficient. No photo, exact birth date, school, child account or sensitive assessment fields in the MVP. Shared guardianship is deferred. |
| Curriculum → CurriculumEntry | A child can have multiple curricula, with one active initially. Ordered entries refer to exactly one LessonRevision or LearningPathRevision through checked foreign keys; a path entry stays visible as a grouping. |
| CurriculumEntry → AssignedLesson → LessonProgress | Adding a standalone lesson creates one assignment; adding a path creates an ordered assignment for each path item, retaining its source item. Progress is unique per assignment and scoped through the child's curriculum. Repeating a lesson in another curriculum/context does not silently complete it there. |
| GenerationRequest → GenerationAttempt | The request stores owner, sanitised inputs, status and resulting draft revision. Attempts record stages, model/provider configuration, request IDs, prompt/template versions, token/image usage, costs and failures. |
| Plan, Subscription, UsageLedger | Subscription state is separate from User. An append-only ledger records allowances, reservations, consumption and releases; Stripe webhook event IDs are deduplicated. |
| ContentReport and AuditEvent | Users can report errors or inappropriate content. Moderation, publication, withdrawal and privileged operations leave an audit trail. |

### Behaviour that follows from these relationships

- Published path items and active learning assignments pin exact revisions. A creator's edits never silently replace a parent's chosen materials or reorder their plan. Updates are explicitly offered; progress remains attached to existing assignments.
- (Withdrawn 18 November 2026: parents can no longer adapt or copy paths or lessons; paths adapted earlier keep their attribution.) Adapting a public path creates a private copy with attribution/provenance. It reuses lesson revisions rather than duplicating every lesson. Public publication is blocked while any referenced lesson revision remains private or unapproved.
- Curriculum membership, bookmarks, publication visibility and learning completion are independent concepts. Saving a path does not create child data or mark lessons complete.
- Hard deletion of referenced published content is restricted. Ordinary retirement removes catalogue discovery while preserving authorised existing assignments. Safety/legal withdrawal blocks future serving of affected assets and visibly marks assignments unavailable; historical completion records remain. Previously downloaded files cannot be recalled.
- Account deletion removes private child/profile data and private content as required; treatment of contributed published materials depends on the contribution licence established in Spec 01. Do not silently assume irrevocable rights to parent contributions.
- Enforce parent ownership in server-side services and database policies where used, including indirect joins. Separately authorise object access; privileged database and storage credentials remain server-only, and jobs explicitly check owner and approved operations.

## Parent experience and visual direction

The parent should feel guided and capable. The owner rejected the initial dark-green, overly adult direction. The current discovery-club identity uses bright blue actions, peach, sunshine yellow and lavender accents, readable slate text, soft shapes and cheerful learning illustrations. Use visible individual-age tiles for 3–13 and illustrated subject choices with names below, rather than dropdowns. Keep all choices discoverable on phones through wrapping rows. See the revised Spec 02 for the current visual/interaction rules; avoid dense dashboards and formal school administration language.

Core navigation: **Explore**, **My Library**, **My Plan**, and **Create** when generation is available. A returning parent's home leads with **Continue learning**; a new parent can browse by age/interest without creating a child profile. Keep Subject/Topic taxonomies available in browsing, but do not make parents understand the database structure.

Give each screen one clear primary action. Lesson cards show age band, approximate time and page count. Lesson detail shows a readable preview, a few learning goals, preparation, **Download PDF**, and **Save**. Use **Add to my child's plan** rather than exposing curriculum jargon. Path editing supports Move up/Move down as well as drag-and-drop. Clearly distinguish saved, assigned and completed states.

Mobile browsing must be comfortable, with usable tablet/desktop previews and clear phone-to-print/download guidance. Avoid forced onboarding, unexplained icons, hidden hover actions, modal chains and automatic child-data collection. Include plain-language loading, empty, error, retry and success states from the foundation, with undo for routine edits where practical.

Target WCAG 2.2 AA: keyboard operation, visible focus, sufficient contrast, accessible forms, screen-reader labels, large touch targets, reduced-motion support and errors that explain recovery. Test the main journeys with parents who have low confidence using websites. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

Privacy is part of product design from the first authenticated release. Child information stays private and out of prompts, public author pages, analytics and logs. Parent-operated accounts do not remove the need to protect children's personal data. Define retention, deletion/export, lawful processing and vendor arrangements before collecting child data. [EDPB guidance](https://www.edpb.europa.eu/topics/key-gdpr-concepts/children_en)

## Sequential specification briefs

Build in this order. A later brief extends earlier working software; database entities should be introduced when their feature needs them, while preserving the versioning and ownership decisions established in Spec 04.

| Spec | Title | Description |
|---|---|---|
| 01 | Product scope, launch audience and validation | Define the parent promise, full ages 3–13 coverage from MVP, launch market/language, content standards and rights, free/premium boundary and measurable beta success criteria. Validate with parents across the age range; record audio as post-MVP and hosting as undecided with AWS under consideration. |
| 02 | Parent UX and visual design foundation | Establish navigation, the discover-to-print journey, key screens, visual tokens, reusable components, plain-language copy and responsive/accessibility rules for parents of children aged 3–13. Include all interaction states and allow future optional audio without building playback yet. |
| 03 | Project, architecture selection and deployment foundation | Establish standard PostgreSQL access, portable deployment packaging and an AWS candidate decision record while preserving the owner's deferred-hosting decision. Set up TypeScript, Next.js, local development, CI, secrets, environments and a working baseline interface using Spec 02; select providers before their dependent features. |
| 04 | Relational model, revisions and access boundaries | Implement catalogue identities, lesson/path revisions, publication states and constraints with migrations and fixtures spanning ages 3–13. Define provider-independent ownership conventions, revision pinning and withdrawal behaviour; support optional audio asset roles without implementing the future audio feature. |
| 05 | Parent authentication and account lifecycle | Add registration, verified email, sign-in, password recovery, sign-out, profiles and protected routes. Establish account export/deletion, role checks, production email delivery and basic authentication abuse protection. |
| 06 | Asset storage and secure delivery | Add MediaAsset records, validated upload flows, private/public derivative handling and authorised download URLs. Include provenance, size/type limits, safe file handling, deletion rules and cleanup of abandoned uploads. |
| 07 | Complete image lesson page authoring | Build an admin editor for lesson metadata and one or two ordered complete image pages. Upload, replace, preview and reorder page files; AI-generated complete pages later use the same asset model. No text-block or separate illustration builder. Preserve revisions, ownership and accessibility descriptions. |
| 08 | A4 rendering, previews and PDF downloads | Assemble complete page images into A4 output and background-render PDFs/previews linked to exact revisions; preserve image aspect ratio without text-block composition. Validate page limits, overflow, readability, grayscale and duplex output; keep optional parent answer sheets separate. |
| 09 | Admin-only AI feasibility pilot | Generate bounded lesson metadata and complete page images into the existing editor using bounded background jobs and an admin spend cap. Evaluate representative lessons across ages 3–13, subjects, factual diagrams, rendering failures, latency and cost before exposing AI to parents. |
| 10 | Editorial review and curated publication | Build the editor/moderator workflow, quality checklist, source and rights records, approval and withdrawal controls. Publish only reviewed revisions with valid assets and record the decision history. |
| 11 | Public catalogue, search and lesson discovery | Deliver subject/topic browsing, age/time/type/difficulty filters, full-text search, useful empty results and public lesson pages. Provide clear previews, parent guidance and resilient PDF download/print instructions. |
| 12 | Curated learning paths | Let admins assemble and publish ordered paths that reuse approved lesson revisions. Show the goal, suitable age, prerequisites, lesson order and suggested next step, with cross-subject reuse where useful. |
| 13 | Personal library | Let parents save/remove lessons and paths and find them again through a simple My Library screen. Keep bookmarks separate from child plans, show availability/update states and preserve permission boundaries. |
| 14 | Ratings, reviews and content reports | Add resource-specific ratings and optional comments, review counts and clear rating summaries. Enforce uniqueness, prevent self-rating, moderate abuse and provide a route to report factual or inappropriate content. |
| 15 | Curated beta readiness and launch | Seed a coherent reviewed catalogue and paths covering ages 3–13, including play-based early-years content, and test with parents across the range. Verify access isolation, storage policies, printing, accessibility, backups/restore, monitoring, abuse controls, SEO and privacy-conscious funnel events before beta. |
| 16 | Parent-created and adapted learning paths | Add private path creation, attributed copying, adding/removing lessons and accessible reordering. Preserve revision history and prevent edits from mutating other parents' plans or public originals. |
| 17 | Private child profiles and simple planning | Add optional nickname/age-band child profiles, curricula and checked lesson/path membership. Keep child data minimal, support multiple children, and review child-data privacy and deletion behaviour before enabling collection. |
| 18 | Assigned lessons, progress and continue learning | Materialise ordered assignments when lessons/paths enter a plan; track completion, undo and repeat learning per assignment. Provide a calm home screen and an understandable next lesson without claiming completion proves mastery. |
| 19 | Content updates and plan maintenance | Offer explicit upgrades to newer published revisions and handle changed path sequences, removed lessons and withdrawn assets. Keep past completion meaningful and show parents exactly what an update would change. |
| 20 | Community submission, moderation and sharing | Extend editorial tools to parent submissions, attributed public creator views and report resolution. Check that all path dependencies can be published and make review status, rejection reasons and public sharing clear. |
| 21 | AI orchestration and evaluation hardening | Extend the pilot into a production pipeline with checkpointed stages, schema/prompt versioning, refusal handling, timeouts, bounded retries and provider error reconciliation. Expand the evaluation set and monitor factual, safety, pedagogical, image and print failures. |
| 22 | Generation allowances and cost controls | Introduce plans/entitlements and a transactional usage ledger with reservation, settlement and release rules. Enforce per-user/global limits, retries within spend budgets, cost visibility and an operational kill switch before parent generation is enabled. |
| 23 | Parent AI creation and draft history | Offer a guided form for age, topic, goals and activity style, with optional free text and no child identity sent to AI. Show allowance, generation status, recoverable errors and private draft history, then allow review, save and download. |
| 24 | AI draft editing and selective regeneration | Let parents edit text, replace an illustration or regenerate one section while preserving accepted work and attribution. Explain incremental allowance use and rerender/validate every changed draft before download or public submission. |
| 25 | Premium subscriptions and billing | Integrate Stripe-hosted checkout and portal, verified/deduplicated webhooks and subscription-driven entitlements. Handle renewals, failed payments, cancellation, billing periods, allowance changes and reconciliation without duplicate grants. |
| 26 | Premium AI release and operational validation | Verify purchase-to-generation journeys, quota races, partial provider failures, cost ceilings, deletion/export and moderation capacity. Conduct a limited paid release with explicit quality/cost/retention gates before expanding access. |
| 27 | Useful recommendations and catalogue depth | Add transparent rules based on age band, interests, prerequisites and explicitly completed work, with explanations and parent control across ages 3–13. Deepen subject coverage and consider localisation or additional paper formats; no part of the agreed age range is deferred to this spec. |
| 28 | Optional AI-generated lesson audio (post-MVP) | Add lesson-linked teaching scripts, AI speech generation, transcript-backed playback, audio variants and secure delivery. Reuse revision/provenance, moderation and generation-budget conventions, with audio-specific cost, quality and regeneration checks. |

### Delivery milestones

- **After Spec 15:** useful internet-accessible curated beta covering ages 3–13 with reviewed lessons, paths, printing, accounts, saves and feedback. The admin AI pilot is available internally; parent AI is not yet public and audio is not included.
- **After Spec 20:** personalised plans, parent-created paths, progress and moderated community contributions.
- **After Spec 26:** controlled parent-facing AI creation and paid subscriptions.
- **Spec 27:** evidence-led expansion; advanced recommendations are not required to validate the initial product.
- **Spec 28:** optional AI audio after the MVP; its position can be reprioritised once the core product is validated, without changing the audience or lesson identity model.

Every detailed feature spec must include its appropriate permission, privacy, accessibility, error handling and verification criteria. Release checks consolidate that evidence; they do not defer basic quality until launch. Infrastructure cost estimates should distinguish baseline vendor spend from per-generation AI/rendering/storage costs and be replaced with measured costs from Spec 09 before setting a price or allowance.

## How to use this roadmap in a later Codex session

Spec 00 records the owner requirements without renumbering this roadmap. Detailed 00–13 specifications live in `docs/specs/`; implementation and verification evidence live in the corresponding `docs/superpowers/plans/2026-10-28-specs-*.md` records. Specs 04–05 add PostgreSQL ownership/versioning and verified accounts; Specs 06–07 add private S3-compatible media and admin image-page authoring with conflict protection and draft recovery. Spec 08 adds watermarked A4 previews, page images, lesson PDFs and a separate parent guide, cached per revision (`docs/specs/08-a4-rendering.md`). Spec 09 adds the admin-only AI pilot: enriched planning, page images, a reviewer agent, a shared safety prompt, moderation, budget controls and a full prompt and cost trace (`docs/specs/09-admin-ai-pilot.md`). Real-provider quality and cost evaluation still needs a key and representative runs. Spec 10 adds editorial review: a submission workflow, a quality checklist, verification sources, approval, publication, unpublishing, withdrawal and reinstatement, enforced in PostgreSQL with an append-only decision history (`docs/specs/10-editorial-review.md`). Spec 11 replaces the sample lessons with the real catalogue of published lessons: search, filters, lesson pages, downloads and printing help (`docs/specs/11-public-catalogue.md`). Specs 12–13 add curated paths pinned to approved lesson revisions and an account-private library, including explicit version updates and retirement/withdrawal handling. Continue with Spec 14. Production SMTP sender delivery, private cloud bucket/IAM verification and hosting configuration remain deployment prerequisites, not completed cloud integrations.

Example request: “Read `product-overall-idea.MD.txt` and `docs/superpowers/specs/2026-10-28-entrello-product-roadmap.md`. Expand Spec 01 into a detailed specification. State assumptions, dependencies, acceptance criteria, security/privacy/accessibility requirements and what is out of scope. Do not implement it yet.”

Once that individual spec is agreed, ask for its implementation. Preserve relevant interface and data decisions in project documentation so subsequent specs extend working behaviour. Resolve remaining owner decisions at the spec that needs them; never interpret an unchosen launch market, price or content licence as already approved.


Implementation update (28 October 2026): Specs 12–13 now add curated revision-pinned paths and account-private saved lessons/paths. Details: `docs/specs/12-curated-learning-paths.md`, `13-personal-library.md`; evidence: `docs/superpowers/plans/2026-10-28-specs-12-13.md`. Continue with Spec 14 (ratings/reviews/reports). Saving remains separate from child planning/progress.

Implementation update (29 October 2026): Spec 14 adds parent ratings and comments (one per account and resource, no self-rating, screened comments, moderation) and content reports with a moderation queue (`docs/specs/14-ratings-reviews-reports.md`). Spec 15 adds the seeded local beta catalogue (74 lessons, 15 paths, ages 3–13, one placeholder image pending real artwork), a readiness check, backups with a restore drill, a readiness probe, SEO with indexing off until launch, anonymous daily funnel totals and a beta dashboard (`docs/specs/15-curated-beta-readiness.md`, `docs/operations/beta-readiness.md`). Evidence: `docs/superpowers/plans/2026-10-29-specs-14-15.md`. Before a public beta: real artwork, parent testing across ages, the privacy notice and the hosting prerequisites above.

Implementation update (29 October 2026): Spec 16 adds private parent-made and adapted learning paths (attributed copies, sealed revision history, Move up/down, position menu and drag-and-drop reordering; reviewers cannot see parent paths) (`docs/specs/16-parent-learning-paths.md`). Spec 17 adds optional minimal child profiles (nickname, learning age, colour), plans with one active plan per child, checked revision-pinned lesson and path entries, undo, export and deletion, and a production switch `CHILD_PROFILES_ENABLED` that stays off until the privacy notice covers child data (`docs/specs/17-child-profiles-and-planning.md`). Evidence: `docs/superpowers/plans/2026-10-29-specs-16-17.md`. Continue with Spec 18 (assignments and progress).

Implementation update (29 October 2026): Spec 16 was revised: parents build paths from lessons saved in their library, with a subject-filtered three-step builder, and share paths with the community without editorial approval (screened text, published lessons only, moderators can stop sharing). Spec 18 adds database-created ordered assignments, per-assignment completion with undo and "do it again", and a Continue learning home screen (`docs/specs/18-progress-and-continue-learning.md`). Spec 19 adds explicit lesson and path updates with an exact "what changes" comparison, kept progress, history for lessons a path drops, and handling of withdrawn lessons (`docs/specs/19-content-updates-and-plan-maintenance.md`). Evidence: `docs/superpowers/plans/2026-10-29-specs-18-19.md`. Continue with Spec 20 (community submission, moderation and sharing); parent path sharing already exists and Spec 20 should build on it.

Implementation update (29 October 2026): Spec 20 adds parent-made lessons submitted through the existing editorial review. The owner decided that rights pass to Entrello on publication, with a versioned per-revision agreement; the terms are a draft needing legal review. Unsubmitted drafts and uploads stay private, even from reviewers. Creator names are optional and public only when chosen, with creator pages and moderator hiding. Parent path sharing (Spec 16) completes the community sharing (`docs/specs/20-community-contributions.md`). Evidence: `docs/superpowers/plans/2026-10-29-spec-20.md`. Continue with Spec 21 (AI orchestration and evaluation hardening).

Implementation update (4 November 2026), beyond the briefs above:
- **One plan per family.** Child profiles were removed (migration 0037): My Plan is now one dated calendar per account, existing plans were merged and all progress kept. Spec 17 is superseded on this point; "no child identity" now holds by design.
- **AI learning paths** (0039–0040): an admin describes a path, one call plans its lessons, and each planned lesson is generated later with the lesson flow.
- **Lesson from uploaded pages** (0049): an admin uploads one or two finished page images; the AI pilot writes every field and files the subject and topic, then saves a private draft (`docs/specs/09-admin-ai-pilot.md`).
- **Read-aloud** (0050): both AI flows write a script for the child with ElevenLabs audio tags; admins edit it and generate audio; published lessons show a player (Spec 09 note). This is an early, partial Spec 28.
- Also: one version per lesson and path with live admin edits (0043, 0045), studio and workshop search, explore order and "Popular this week", a redesigned review queue, admin deletion of never-published drafts, and a styled confirm dialog instead of browser pop-ups.

## Status of Specs 21–28 (5 November 2026)

Checked against the code and database. The first gate is not a spec: **the AI pilot has never run on the real provider.** There are 15 requests in the database, all on the fake provider, and only one evaluated. The assessment above requires real quality and cost evidence before parent AI, so that run comes first.

| Spec | Status | What exists | What is missing | Still makes sense? |
|---|---|---|---|---|
| 21 AI orchestration and evaluation hardening | Partly done | Checkpointed stages and resume after a crash; prompt version on every attempt; refusal handling; timeouts and bounded retries with back-off; possibly billed calls marked "uncertain" with estimated cost; pause switch; full trace with CSV export; admin evaluation (1–5, usable, notes). Beyond the brief: AI paths, upload-to-lesson, a reviewer agent that redraws pages. | Real-provider runs; a fixed evaluation set re-run when prompts change; failures tracked by type (fact, safety, teaching, image, print) with alerts; a way to resolve "uncertain" calls; several jobs per worker and a running spend counter instead of one global lock. | Yes. Do it next. |
| 22 Generation allowances and cost controls | Not started | Global monthly budget, per-request cap, 30 requests per hour per admin, pause switch. | Plans and entitlements; a usage ledger (reserve, settle, release); per-parent limits and fairness. | Yes, before any parent AI. It can start as a free monthly quota per parent, without billing. |
| 23 Parent AI creation and draft history | Not started | Admin-only versions to build on: the AI form, upload-to-lesson, "Creating your lesson" and the request trace. Requests, policies and drafts are admin-only throughout. | Parent-owned requests and policies; drafts in My lessons; status and history for parents; stricter checks; no access to admin prompt templates. | Yes. Child profiles are gone, so "no child identity" is simpler. |
| 24 AI draft editing and selective regeneration | Partly done (admins) | Admins edit every text field and replace a page by upload. | "Regenerate this page with these instructions", with allowance use and a fresh print check. | Yes, reworded: pages are whole images, so "replace an illustration or regenerate one section" becomes **regenerate one page**. |
| 25 Premium subscriptions and billing | Started (18 November 2026) | Free/Premium lessons and paths, a separate subscription record, a mocked checkout that always succeeds, the pricing page (Premium €6.99 a month or €59 a year, Creator shown as coming soon) and server-side locks. See `docs/superpowers/specs/2026-11-18-premium-access-design.md`. | Stripe Checkout and portal, webhooks, renewals and failed payments. | Yes. Prices are provisional, in EUR. |
| 26 Premium AI release and operational validation | Not started | — | The release checks themselves. | Yes. It is a release gate, not a feature. |
| 27 Useful recommendations and catalogue depth | Partly done | "Related lessons" scored by tags, topic, subject and age; "Popular this week" in Explore; Continue learning on My Plan. | Rules based on interests, prerequisites and completed lessons; "Because you…" explanations and parent control; more subjects (for example reading and writing, nature, feelings and friendship, body and health, life skills); other paper formats or languages. | Yes. With one plan per family, recommendations are per family rather than per child. The "Marvel Heroes" subject should become an original theme because of trademark risk. |
| 28 Optional AI-generated lesson audio | Mostly done | AI-written script with ElevenLabs audio tags; admin editing in a collapsed panel; Generate audio with a cost confirmation; audio marked out of date when the script changes; public player with byte-range delivery; fake voice for development. | Real ElevenLabs runs; several versions per lesson (language, voice); an approval step for audio on its own; a family-facing transcript for accessibility; a safety check after admin edits to the script; generation through the worker queue; audio cost in the AI budget and trace. | Yes. The owner chose a narrator who speaks **to the child** rather than audio for the parent to teach; later work follows that. |

Suggested order: run the real-provider evaluation and finish 21; then 22 and 23 together, then 24; 25 and 26 once pricing is decided; 27 and the remaining 28 work alongside as smaller pieces.
