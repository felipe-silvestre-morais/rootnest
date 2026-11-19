# 3. AI generation

The **AI pilot** is an admin-only tool that makes **private drafts**. Nothing it produces reaches families until an editor reviews and publishes it, like any other lesson. This page explains what the pilot can make, how a request moves through the queue and the worker, how safety, spending and retries work, and where to look when something goes wrong.

Code: `src/server/ai/` (service, pipeline, providers, prompts, pricing), `src/config/ai.ts` and `ai-models.ts`, `src/features/ai/` (input validation), `scripts/ai-worker.ts`. Tables: `generation_request`, `generation_attempt`, `ai_pilot_control`. The full functional spec is [Spec 09](../specs/09-admin-ai-pilot.md).

## 3.1 What the pilot can make

Every request has a `kind`. All kinds share the same queue, budget, safety checks and trace.

| Kind | Started from | Model calls (in order) | Result |
|---|---|---|---|
| `lesson` | AI pilot → New lesson, or **Generate lesson** on a planned path lesson | input moderation → page image ×1–2 (+ moderation each) → lesson details (+ moderation) | A private AI lesson draft (`lesson.origin = 'ai'`) |
| `upload` | AI pilot → From uploaded pages | moderation of each uploaded page → lesson details, which also choose the subject, topic and ages (+ moderation) | A private draft that uses the uploaded pages |
| `page_edit` | Lesson Studio → Redraw page | input moderation → image edit of the current page (+ moderation) | A new page image the admin may choose to use |
| `details_refresh` | Lesson Studio → Rewrite details | (moderation of notes) → lesson details from the current pages (+ moderation) | New details the admin may choose to use |
| `path` | Path workshop → Create with AI | input moderation → path outline (+ moderation) → cover image (+ moderation) | A private draft path with **planned lessons** and a cover |
| `path_cover` | Path editor → New cover | (moderation of the brief) → cover image (+ moderation) | A new cover, applied straight away |

Read-aloud audio is separate. It isn't queued: an admin's click in Lesson Studio sends the lesson's narration script to OpenAI's Realtime model `gpt-realtime-2.1-mini` from the web app (`src/server/voice/`), in the voice chosen on the AI pilot's Models tab (cedar by default). Bracketed audio tags in older scripts are removed and `[pause]` becomes an ellipsis; the transcript is compared with the script and a reading that strays is flagged in the studio. Its cost is checked against, and counts toward, the monthly AI budget.

## 3.2 End to end

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant Web as Web app
  participant PG as PostgreSQL
  participant W as AI worker
  participant OAI as OpenAI
  participant S3 as Private storage

  Admin->>Web: submit request (topic, ages, goal, pages…)
  Web->>Web: validate input, check admin, pilot not paused, 30 requests/hour limit
  Web->>PG: INSERT generation_request (status queued)<br/>with prompts, models and quality frozen in
  Web-->>Admin: request page that follows progress

  loop every 3 s
    W->>PG: claim_generation_request()<br/>(oldest queued, SKIP LOCKED, 15-min lock)
  end
  PG-->>W: request id + owner
  loop each stage not yet in the checkpoint
    W->>PG: reserve worst-case cost under a global lock,<br/>INSERT generation_attempt (started)
    W->>OAI: model call
    OAI-->>W: result + usage
    W->>PG: settle attempt (tokens, cost, latency, response)
    opt image result
      W->>S3: store image as a media_asset (origin ai, rights noted)
    end
    W->>OAI: moderation of the result
    W->>PG: save checkpoint
  end
  W->>PG: create private draft (lesson or path)<br/>status ready_for_review, outcome text
  Admin->>Web: open draft in Lesson Studio or the path editor
  Admin->>Web: edit, then submit for editorial review
```

## 3.3 Inside a lesson request

```mermaid
flowchart TD
  Q[Request queued] --> IM{Input moderation}
  IM -- flagged, not contextual --> B[blocked]
  IM -- ok --> P1[Draw page 1<br/>image model, prompt from the page template]
  P1 --> M1{Image moderation}
  M1 -- flagged --> B
  M1 -- ok --> T{Two pages?}
  T -- yes --> P2[Draw page 2 as an edit<br/>with page 1 attached]
  P2 --> M2{Image moderation}
  M2 -- flagged --> B
  M2 -- ok --> D
  T -- no --> D[Write lesson details<br/>text model reads the finished pages]
  D --> SA{Model says safe?<br/>no refusal?}
  SA -- no --> B
  SA -- yes --> DM{Details moderation}
  DM -- flagged --> B
  DM -- ok --> L[Create private AI draft<br/>pages + details + narration]
  L --> R[ready_for_review]
```

1. **The pages come first.** Each page is drawn straight from the creator's request merged into the page image template. Page 2 is drawn as an **edit with page 1 attached**, so its activity practises what page 1 actually shows.
2. **Then the details.** One structured-output call reads the finished page images and writes the title, summary, objectives, prerequisites, tags, parent guidance, answers, alt text for each page and a read-aloud script. The JSON schema is strict: every field is required and no others are allowed. `normaliseDetails` then trims lengths and records anything outside the length guide as `notes`.
3. **The draft** is created through the normal authoring service (`createLesson(..., 'ai')`), so it follows the same rules as a hand-made lesson.

Earlier versions had a second model review every page. That reviewer was removed, but old requests keep their reviews in the trace.

## 3.4 Inside a path request

```mermaid
flowchart LR
  A[Admin: topic, ages,<br/>lesson count, goal] --> O[Path outline<br/>one text call, strict schema]
  O --> OM{Outline moderation}
  OM -- ok --> DP[createPlannedPath:<br/>private draft path +<br/>path_planned_lesson rows]
  DP --> C[Cover image<br/>landscape, no words]
  C --> CM{Image moderation}
  CM --> Done[ready_for_review]
  C -. cover failed .-> Done
  Done --> G[Admin: Generate lesson<br/>on each planned lesson]
  G --> LR[one lesson request each<br/>§3.3, linked by request_id]
  LR --> Rev[Editorial review]
  Rev --> Pub[Publish path:<br/>published planned lessons join<br/>after existing lessons]
```

A cover that fails isn't fatal. The path is still ready, and the outcome says to make a cover later. Admins can also add existing published lessons to an AI path (**Add existing lessons**). Those come before the planned ones.

## 3.5 Prompts

Admins edit the prompts on the **AI pilot → Prompts** tab. Each is a column of `ai_pilot_control`, and a null column means Entrello's default (`promptSettings` in `service.ts`).

| Setting | Used for |
|---|---|
| `safety_rules` | Added to **every** text and image call, inside a fixed heading so request text is treated as data |
| `prompt_template`, `page_two_template`, `page_rules` | Page images (page 1, page 2 and the rules for both) |
| `details_template`, `writing_rules`, `narration_rules` | Lesson details and the read-aloud script |
| `upload_template` | Lessons from uploaded pages |
| `edit_template` | Page redraws |
| `path_template`, `path_rules` | Path outlines |
| `cover_template` | Path covers (always with a "no words" rule) |

When a request is created, the current prompts are **merged and copied into `generation_request.input`**, so editing a prompt later never changes a request already queued. Every attempt also records `PROMPT_VERSION` (in `prompts.ts`). Bump it whenever a prompt or schema in code changes.

## 3.6 Models and quality

Each request runs on the models it was **created** with. The admin's choice on **AI pilot → Models** (`ai_pilot_control.text_model`, `image_model`, `image_quality`) is copied into the request's `text_model`, `image_model` and `image_quality` columns. If nothing is chosen, the deployment defaults apply:

| Role | Default | Setting | Options listed |
|---|---|---|---|
| Text (details, outlines) | `gpt-6.1-terra` | `AI_TEXT_MODEL` | `gpt-6-luna`, `gpt-6.1-sol`, `gpt-5-mini` (shuts down 11 Dec 2026) |
| Images (pages, redraws, covers) | `gpt-image-2.6-sunburst` | `AI_IMAGE_MODEL` | `gpt-image-2.6-flare`, `gpt-image-2.5-sunburst`, `gpt-image-2` |
| Image quality | `medium` | `AI_IMAGE_QUALITY` | `low`, `medium`, `high` |
| Moderation | `omni-moderation-latest` | `AI_MODERATION_MODEL` | Fixed; free |
| Reasoning effort | `low` | `AI_REASONING_EFFORT` | `minimal` … `high` |

Pages are 1024×1536 (portrait) or 1536×1024 (landscape), and covers are 1536×1024. The catalogue lives in `src/config/ai-models.ts`, and prices in `src/config/ai.ts` (override with `AI_PRICING_JSON`). Because each request records its models, the **Requests** tab can compare cost, time and ratings by model.

**Providers.** `AI_PROVIDER=openai` calls `/v1/responses`, `/v1/images/generations`, `/v1/images/edits` and `/v1/moderations` over plain HTTPS (`openai.ts`, with a 240 s timeout by default). `AI_PROVIDER=fake` (`fake.ts`) returns deterministic offline results for development and tests, and costs nothing.

## 3.7 Safety

There are several layers, and each one can stop the request as `blocked`:

1. **Input moderation** of the admin's words. These get context: a flag only in `violence`, `illicit`, `harassment`, `hate` or `self-harm` is allowed, so that, for example, a history lesson about a war can proceed. Any other category blocks.
2. **Safety rules** are added to every model call.
3. **The model's own verdict.** Text calls must return `safety.appropriate = true`, and a refusal blocks.
4. **Output moderation** of every generated image, outline and set of details. Here **any** flag blocks.
5. **Editorial review.** AI drafts are `origin = 'ai'`, private, and need the full review checklist before anyone outside the admin team sees them. Their image assets record the model and request in `rights`, and their `licence` says editorial review is required.

## 3.8 Spending limits

`call()` in `pipeline.ts` wraps every model call:

```mermaid
flowchart TD
  S[Before a call] --> L[Take global advisory lock<br/>entrello-ai-spend]
  L --> P{Pilot paused or disabled?}
  P -- yes --> SP[status paused]
  P -- no --> M{Month spend + worst-case<br/>> monthly budget?}
  M -- yes --> BS[status budget_stopped]
  M -- no --> R{Request spend + worst-case<br/>> per-request cap?}
  R -- yes --> BS
  R -- no --> I[Insert attempt with estimated_usd,<br/>release lock, call provider]
  I --> OK{Result}
  OK -- success --> ST[Settle to reported usage<br/>cost_basis reported]
  OK -- timeout or dropped --> U[status uncertain:<br/>keep the estimate as cost]
  OK -- 429 or 5xx --> RT[Retry up to 3 tries,<br/>backoff 1 s, 2 s]
  OK -- other error --> F[status failed]
```

- **Defaults:** `AI_PILOT_MONTHLY_BUDGET_USD=25` and `AI_REQUEST_MAX_USD=1.5`. Admins can also pause the whole pilot instantly (`ai_pilot_control.paused`). A paused pilot stops new claims, and running requests stop before their next call.
- **Worst-case reservations** come from `pricing.ts` (`estimateText`, `estimateImage`, `estimateEdit`). The real cost is usually lower.
- **Uncertain calls** (a timeout or a dropped connection) may still have been billed, so they keep their estimate. Reconcile them with the OpenAI dashboard.

## 3.9 Failure, retry and resume

- **Checkpoints.** After each stage the worker writes `generation_request.checkpoint`: input checked, each page's asset, details, the draft id. A request that is resumed or picked up again skips finished stages, so they are **not paid for twice**.
- **Crashed worker.** A `running` request whose 15-minute lock has expired is claimed again. Attempts left `started` are marked `uncertain`, keeping their estimate.
- **Resume.** Requests that are `failed`, `budget_stopped` or `paused` can be re-queued from their page. `blocked` requests stay blocked.

| Status | Meaning |
|---|---|
| `queued` | Waiting for the worker. If it stays queued, the worker isn't running |
| `running` | The worker has it (lock renewed with each call) |
| `ready_for_review` | Done: the draft, path, redraw or details are ready to check |
| `blocked` | A safety layer stopped it. Final |
| `failed` | A call failed after retries, or output couldn't be read. Can be resumed |
| `budget_stopped` | The monthly or per-request limit would be exceeded. Can be resumed |
| `paused` | The pilot was paused mid-request. Can be resumed |

## 3.10 The trace and analytics

Every model call is a `generation_attempt` row. It stores:

- the stage, page, try number and model
- the system and user prompts and the parameters
- the response (or its size, for images) and the provider's request id
- every token count
- the estimated and actual cost, the cost basis and the latency

Admins see this on each request's page, can rate a result (`evaluation_rating`, `evaluation_usable`, notes), and can download **Requests CSV** and **Calls CSV**. The CSV cells are made safe for spreadsheets. The **Requests** tab filters by model, kind, status, quality and date, and splits the numbers by model.

## 3.11 Running it

| Where | How |
|---|---|
| Local, offline | `AI_PILOT_ENABLED=true`, `AI_PROVIDER=fake`, restart the app, run `npm run ai:worker -- --watch` |
| Local, real | Also set `AI_PROVIDER=openai` and `OPENAI_API_KEY`. The worker must be able to reach `api.openai.com` |
| Deployed | Run the worker as its own long-running process next to the web app (see [4. AWS deployment plan](04-aws-deployment-plan.md)) |

**Troubleshooting:**

| Symptom | Likely cause |
|---|---|
| "This lesson is still waiting to start" | No AI worker running |
| Fails instantly with "The provider could not be reached" | The network or TLS is blocking OpenAI. On machines that inspect HTTPS, Node needs `--use-system-ca`, which the npm scripts already pass |
| `budget_stopped` | Raise the budget or wait for the next month, then resume |
| Changed `.env.local` but nothing changed | The worker and the web app read settings only at start. Restart both |
