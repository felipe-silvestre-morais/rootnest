# Spec 00 — Project charter

Status: established from the owner's instructions, 28 October 2026.

The original roadmap begins at 01. Spec 00 names the project baseline requested when the owner authorised implementation of 00–03; it does not renumber any existing spec.

## Binding requirements

- Rootnest is an internet web app operated by parents of children aged **3–13**, from MVP onward. Catalogue, paths, personalisation, UX and AI must serve that whole range.
- Lessons are independent educational units reused in ordered learning paths. Classification and sequencing remain separate.
- Printable lessons contain one or two A4 pages. Parent guidance and answers can be separate. Ages 3–5 include conversation, play and hands-on learning rather than requiring independent reading.
- Text and illustrations will be AI-assisted, structured, reviewed and rendered into controlled layouts. Generated material is never automatically trusted or published.
- A lesson may later include optional AI-generated teaching audio. Audio is post-MVP and links to the same lesson revision; assets must not be image-only.
- Use PostgreSQL. **Do not use Supabase.** Cloud hosting is deferred; consider ordinary AWS infrastructure. No cloud provisioning, public deployment or paid API calls in 00–03.
- The UI must be beautiful, intuitive and approachable for parents with limited confidence online, with restrained child-related details.
- Child data stays optional, private and minimal. No child sign-in or child-facing chat in the initial product.

## Current delivery boundary

00 establishes this charter. 01 provides product scope, coverage and a runnable research protocol; actual interviews require participants and must not be claimed as completed. 02 provides UX rules, design tokens and an implemented responsive foundation. 03 provides a reproducible Next.js/TypeScript app, local PostgreSQL configuration, automated checks, CI and portable container packaging.

Database domain schema, accounts, uploads, PDFs, community, AI, audio and billing are subsequent specs. The foundation uses clearly identified illustrative lessons, not a published or educationally reviewed catalogue. It must not simulate successful saving, authentication or downloading.

## Authority

Read this charter, the current roadmap and the relevant individual spec before extending the app. Owner requirements override earlier recommendations. Remaining commercial or legal decisions must be recorded as provisional rather than presented as owner-approved.
