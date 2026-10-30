# Spec 09 — Admin-only AI feasibility pilot

Implements roadmap 09 at the owner's request of 28 October 2026. Owner additions: **trace cost, prompts and everything needed for analysis; pass a safety prompt so nothing harmful is produced; enrich the prompt so the model returns the lesson's data as well as the page image; add a second agent that reviews each image for errors.** PostgreSQL, no Supabase, ages 3–13, complete image pages (Spec 07), watermarked rendering (Spec 08) and deferred hosting remain fixed. Parents cannot use AI in this spec.

## What an admin does

`/admin/ai` (AI pilot) offers a guided form: subject and topic, age range 3–13, one or two pages, what the child should learn, an activity style (explain-and-practise, hands-on play, puzzle, colouring and talk, quick quiz), and optional notes. No child identity is requested or sent. Submitting queues a request; a background worker (`npm run ai:worker`) runs it. The request page shows live status, each stage with model, tokens, cost and latency, the exact prompts and responses, the reviewer's findings per page, the generated pages, and a link to the private draft lesson that opens in Lesson Studio with an "AI-generated, unreviewed" notice. Admins record an evaluation (quality 1–5, usable as-is, notes) for the feasibility analysis, and can download CSVs of requests and attempts.

## Pipeline

Each stage is a recorded attempt. Completed stages are checkpointed on the request, so a retry or a crashed worker resumes without paying again.

1. **Input check** — local validation (lengths, ages, no email addresses, phone numbers or links in free text) and the provider's moderation endpoint on the free text. Flagged input stops the request as *blocked*; nothing else is paid for.
2. **Lesson plan (enriched prompt)** — one structured-output call returns everything the lesson needs: title, summary, difficulty, ages, learning goals, prerequisites, parent guidance, answers, a self-assessed safety verdict, fact checks with confidence, and for each page its purpose, an accessibility description, the exact words that must appear and a complete page-image prompt. The plan is validated against the Spec 07 lesson rules (ages clamped to the requested range) and its text is moderated. Refusals and unsafe self-assessments block the request.
3. **Page image** — one image-generation call per page, portrait or landscape A4-friendly size. The prompt is the safety prompt + Rootnest page style + the planned page prompt + the exact text to render, and forbids logos, real people, brands, websites and watermarks (Rootnest adds its own when rendering). The image is moderated, then stored through the Spec 06 ingest path (`origin: ai`, provenance names the model and pilot).
4. **Image review (second agent)** — a vision model, with its own reviewer prompt, compares each image with the plan: spelling and exact text, factual and counting correctness, answer consistency, age fit, safety, legibility and printability (cut-off text, clutter, tiny type). It returns *pass*, *revise* (with instructions) or *reject*, scores and issues. *Revise* regenerates that page with the reviewer's instructions (default at most one regeneration per page) and reviews again. *Reject* for safety blocks the request; other remaining issues are kept and shown.
5. **Save draft** — a new private lesson (`origin: ai`) with the planned metadata and the generated pages. The request becomes *ready for review*. The draft is never published automatically; Spec 10 editorial review still applies.

## Safety prompt

Every text, image and review call carries the same safety rules: content is for children aged 3–13 and their parents; no violence, weapons, frightening, sexual, hateful, self-harm, drug, alcohol or gambling content; no real or identifiable people, children's names, personal data, brands, logos, trademarks or copyrighted characters; inclusive, respectful, culturally neutral depictions; factual accuracy over invention; no instructions that could injure a child; refuse rather than comply when a request conflicts with these rules. Moderation runs on input, generated text and generated images. Moderation and the safety prompt do not replace human editorial review.

## Trace and analysis

`generation_request` stores the owner, sanitised input, status, checkpoints (plan, pages, reviews), resulting revision, total cost, timings and the admin's evaluation. `generation_attempt` stores, for every provider call: stage, page and iteration, provider and model, prompt version, the exact system/user prompts and request parameters, the response (structured output, refusal, moderation categories, review — never image bytes; images are linked by asset id), provider request id, token usage (text/image input, output, cached, reasoning), estimated and actual cost, latency, status and error. The admin pages summarise spend this month against the budget, average cost and latency per lesson, review pass rates and evaluation scores. CSV exports support offline analysis. Traces contain admin-written prompts but no child data.

## Cost controls

The pilot is off unless `AI_PILOT_ENABLED=true`, and an admin **Pause** switch stops new provider calls immediately (an operational kill switch). Before each call the worker reserves its worst-case estimated cost inside a serialised transaction: if this month's provider spend (actual where known, estimates for in-flight or uncertain calls) plus the reservation exceeds `AI_PILOT_MONTHLY_BUDGET_USD` (default 25), or the request's total would exceed `AI_REQUEST_MAX_USD` (default 1.50), the request stops as *budget stopped*. After the call the attempt settles to actual cost from reported usage. A call that times out after sending is recorded as *uncertain* at its estimated cost for reconciliation with the provider dashboard. Retryable provider errors (429/5xx) retry at most twice per stage with backoff; one worker processes one request at a time; stale claims are recovered after 15 minutes.

## Providers and configuration

The OpenAI adapter uses plain HTTPS (Responses API with strict JSON-schema structured outputs and image input; Image API; Moderation API). Model ids and prices are configuration because both change: `AI_TEXT_MODEL` (default `gpt-5-mini`), `AI_REVIEW_MODEL` (default `gpt-5-mini`), `AI_IMAGE_MODEL` (default `gpt-image-2`), `AI_IMAGE_QUALITY` (default `medium`), `AI_PRICING_JSON` to override per-1M-token prices. Defaults were taken from OpenAI's pricing page on 28 October 2026 and must be re-checked before relying on cost figures. When image usage is not reported, cost falls back to configured per-quality token estimates and is marked *estimated*. A deterministic `fake` provider (development and tests only) exercises the full pipeline, costs and failure paths without paid calls.

## Out of scope

Parent-facing AI, allowances and billing (Specs 22–26), production job hosting, editing a single page region (Spec 24), audio, automatic publication. Real-provider quality, latency and cost results require running the pilot with a key and are not claimed by this implementation.

## Acceptance

Admin queues a request; the worker plans, generates, reviews (including one revise-and-regenerate), and saves a private AI draft with metadata and pages; every call is traced with prompts, usage, cost and latency; unsafe input is blocked before paid generation; disabled/paused/over-budget pilots make no provider calls; a crashed request resumes from its checkpoint; non-admins cannot see requests or traces; CSV export and evaluation work; desktop and phone pages are accessible.
