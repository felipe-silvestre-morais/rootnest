# OpenAI Read-aloud Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lesson read-aloud audio is made by OpenAI `gpt-realtime-2.1-mini` (voice cedar, lively and playful), with
ElevenLabs tags stripped, spend counted in the AI budget, and the voice shown and chosen on the AI pilot pages.

**Architecture:** A new `openai` `VoiceProvider` opens a Realtime WebSocket, collects the 24 kHz PCM16 deltas plus the
transcript and usage, and encodes MP3. `makeReadAloud` cleans the script, checks the budget, records a
`read_aloud_charge` row and stores a mismatch flag. The voice choice lives in `ai_pilot_control` like the text and image
models.

**Tech Stack:** Next 16, React 19, node-postgres, Vitest, Node 24 global `WebSocket`, `@breezystack/lamejs` (MP3).

**Spec:** `docs/superpowers/specs/2026-11-16-openai-read-aloud-design.md`

## Global Constraints

- Never `window.confirm`/`alert`/`prompt`; use `confirmAction`. Results and errors go in `role="status"` or `role="alert"` text.
- Migrations only add or redefine; never reset or reseed local data.
- Defaults: `VOICE_MODEL=gpt-realtime-2.1-mini`, `VOICE_NAME=cedar`. Voices: alloy, ash, ballad, coral, echo, sage, shimmer, verse, marin, cedar.
- Prices per 1M tokens: text input $0.60, audio output $20. Override them with `VOICE_PRICING_JSON` as `{"textIn":0.6,"audioOut":20}`. This is my call: the shared `Price` type has no audio field.
- Pin exact dependency versions, as package.json does.
- Remove every `ELEVENLABS_*` setting and the `VOICE_USD_PER_1K_CHARS` setting.
- Match the project's dense code style: one-line functions and short comments.

## Review Focus

1. Any script with no words left after cleaning (only tags) → a 400 "Write the read-aloud script…", with no API call. Task 1/3.
2. The Realtime socket closes or sends an `error` event before `response.done` → a `VoiceError` with OpenAI's message, never a hang. Task 2.
3. The month budget is already spent → a 429-style `ContentError` before any call, and no charge row. Task 3.
4. An unknown voice saved or set in the environment (for example `onyx`) → a config problem shown in the studio and Models tab, not a broken call. Tasks 1 and 4.
5. A response that comes back with zero audio deltas → "returned no audio". The existing check must still run after MP3 encoding. Task 2.

---

### Task 1: Script cleaning, transcript check and voice config

**Files:**
- Create: `src/server/voice/spoken.ts`
- Rewrite: `src/config/voice.ts`
- Test: `tests/unit/voice.test.ts` (replace the ElevenLabs cases)

**Interfaces:**
- Produces:
  - `spokenText(script:string):string`
  - `scriptMismatch(script:string,transcript:string):number`: the share of script words missing from the transcript, a fraction from 0 to 1.
  - `VOICES:readonly string[]`
  - `VoiceConfig={provider:'openai'|'fake';apiKey;baseUrl;model;voice;style;prices:{textIn:number;audioOut:number};timeoutMs;problem}`
  - `readVoiceConfig(env)`
  - `DEFAULT_VOICE_STYLE:string`

- [ ] Tests:
  - `spokenText('[warmly] Hello! [pause] Ready? [PAUSE]Go')` is `'Hello! … Ready? … Go'`.
  - `spokenText('Hi [laughs] , there')` is `'Hi, there'`.
  - `spokenText('[excited]')` is `''`.
  - `scriptMismatch('Hello there friend','hello, there friend!')` is `0`.
  - `scriptMismatch('one two three four','one two')` is `0.5`.
  - The config defaults to `fake` in development with no key, and to `openai`, `gpt-realtime-2.1-mini` and `cedar` with `OPENAI_API_KEY`.
  - `VOICE_NAME=onyx` gives a problem matching `/VOICE_NAME/`.
  - Production with no key gives a problem matching `/OPENAI_API_KEY/`.
  - `VOICE_PROVIDER=fake` in production gives a problem matching `/development/`.
- [ ] Run `npx vitest run tests/unit/voice.test.ts`. It should fail.
- [ ] Implement. `baseUrl` comes from `OPENAI_BASE_URL` (the same default as `src/config/ai.ts`). Apply the HTTPS rule outside development. `VOICE_STYLE` overrides `DEFAULT_VOICE_STYLE`, which reads: "You are a lively, playful primary-school teacher reading to a child aged 5 to 9: a bright, expressive, smiling voice, a lively but clear pace, and real pauses after questions so the child can answer."
- [ ] Run the test again. It should pass. Commit.

### Task 2: OpenAI Realtime provider and MP3 encoding

**Files:**
- Modify: `src/server/voice/provider.ts`. Remove ElevenLabs; add `createOpenAiVoiceProvider`.
- Create: `src/server/voice/mp3.ts`
- Modify: `package.json`. Add an exact `@breezystack/lamejs` version.
- Test: `tests/unit/voice-openai.test.ts`

**Interfaces:**
- Consumes: `VoiceConfig` from Task 1.
- Produces:
  - `Speech={bytes;contentType:'audio/mpeg'|'audio/wav';requestId;transcript:string;usage:{textIn:number;audioOut:number}}`
  - `VoiceProvider.speak(text:string,instructions:string):Promise<Speech>`
  - `pcmToMp3(pcm:Buffer,rate=24000):Buffer` (mono, 64 kbps)
  - `createVoiceProvider(config)`, which takes an optional WebSocket constructor for tests: `createOpenAiVoiceProvider(config,Socket=WebSocket)`.
- Protocol:
  - Connect to `${baseUrl→wss}/realtime?model=${model}` with the `Authorization: Bearer` header. Node's `WebSocket` accepts `{headers}` as its second argument; check this works on Node 24 first. If it doesn't, use the subprotocol form `['realtime','openai-insecure-api-key.'+key]`.
  - On open, send `session.update` with `{type:'realtime',output_modalities:['audio'],audio:{output:{voice,format:{type:'audio/pcm',rate:24000}}},instructions}`.
  - Then send `response.create` with `{response:{instructions:\`${instructions}\n\nSay exactly the following, word for word, adding nothing:\n\n${text}\`}}`.
  - Append the base64 from each `response.output_audio.delta`.
  - Take the transcript from `response.output_audio_transcript.done` (or from `response.done`'s output content `transcript`).
  - On `response.done`, read `usage.input_token_details.text_tokens` and `usage.output_token_details.audio_tokens`, then close the socket.
  - An `error` event, an early close or a timeout rejects with a `VoiceError`. A 401-like `invalid_api_key` message says "OpenAI refused the API key. Check OPENAI_API_KEY."
- Fake provider: keep the chime. Return `transcript:text` and zero usage. `fake:error` still throws.

- [ ] Tests, using a `FakeSocket` class that records what is sent and replays scripted events:
  - The provider sends `session.update` with `voice:'cedar'`, then `response.create` containing "Say exactly".
  - It joins the deltas and returns `audio/mpeg` bytes starting with an ID3 or `0xFF 0xFB/0xF3` frame sync.
  - It returns the transcript and the usage.
  - An `error` event rejects with the event's message.
  - A close before `response.done` rejects.
  - A `response.done` with no deltas rejects with /no audio/.
  - `pcmToMp3` of one second of silence returns more than 0 bytes.
- [ ] Run the tests. They should fail. Run `npm install @breezystack/lamejs@<exact>`. Implement.
- [ ] Run the tests again, plus `npm run typecheck`. They should pass. Commit.

### Task 3: Migration, budget and the service

**Files:**
- Create: `migrations/0069_openai_read_aloud.sql`
- Modify: `src/server/voice/service.ts`, `src/app/api/admin/lessons/[id]/read-aloud/route.ts`, `src/server/authoring/service.ts:95-97`
- Test: `tests/integration/read-aloud.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2, `readAiConfig().monthlyBudgetUsd`.
- Produces:
  - `readAloudEstimate(text,config):number` (USD)
  - `makeReadAloud(pool,store,actor,id,config,provider,budgetUsd)`, which returns `{createdAt,fresh:true,mismatch:boolean}`
  - `getLesson(...).audio` adds `mismatch:boolean`
  - `voiceChoice(client):Promise<{voice:string|null}>` and `voiceConfigFor(pool,actor,config)`, which applies the saved voice when it is in `VOICES`.
- Migration:
  - `ALTER TABLE lesson_narration ADD COLUMN audio_mismatch boolean NOT NULL DEFAULT false`
  - `ALTER TABLE ai_pilot_control ADD COLUMN voice_name text CHECK(char_length(voice_name)<=40)`
  - `CREATE TABLE read_aloud_charge(id uuid PK default gen_random_uuid(), revision_id uuid REFERENCES lesson_revision ON DELETE SET NULL, provider text NOT NULL, model text NOT NULL, voice text, cost_usd numeric(10,4) NOT NULL, created_by text REFERENCES auth_user ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now())`
  - RLS on `read_aloud_charge`: admins insert and select.
  - `CREATE OR REPLACE FUNCTION ai_month_spend` with a third `+ (SELECT … FROM read_aloud_charge …)` term.
- Service:
  1. Read the script and run it through `spokenText`. If the result is empty, raise the existing "Write the read-aloud script…" error.
  2. Compute the estimate: `ceil(words/150*60*50*1.25)` audio tokens plus the instruction tokens from `tokensFor`.
  3. If `ai_month_spend(provider)+estimate>budgetUsd`, raise `ContentError("This month's AI budget is used up. Audio can't be made until next month or a higher budget.",429)`.
  4. Run the rate limit, as now.
  5. Call `speak(spoken,config.style)`.
  6. Compute the cost from the usage, with the prices from Task 1.
  7. `mismatch=scriptMismatch(spoken,transcript)>0.05`.
  8. Keep the hash on `provider\nmodel\nvoice\nstyle\nscript`.
  9. In the save transaction, insert `read_aloud_charge` and set `audio_mismatch`.
  10. Record a charge whenever the provider succeeded, including when the script changed in the meantime. The money was spent.
- Route: pass `readAiConfig().monthlyBudgetUsd` and `voiceConfigFor(...)`.

- [ ] Tests, updated to the fake config:
  - The existing flows still pass.
  - After `makeReadAloud`, a `read_aloud_charge` row exists for the revision.
  - With `budgetUsd=0` and a non-fake config price, a stubbed provider makes it reject with status 429 and no provider call.
  - A provider stub returning `transcript:'something else entirely'` gives `mismatch:true`, and `getLesson().audio.mismatch` is true.
  - A tags-only script rejects with 400.
- [ ] Run `npm run db:migrate` (the local data stays), then `npm run test:integration -- read-aloud`. It should fail.
- [ ] Implement. Run it again. It should pass. Commit.

### Task 4: AI pilot Models, How it works and Overview

**Files:**
- Modify: `src/app/admin/ai/(tabs)/models/page.tsx`, `src/components/ai/model-picker.tsx`, `src/app/api/admin/ai/control/route.ts`, `src/server/ai/service.ts` (add `setVoiceChoice`), `src/app/admin/ai/(tabs)/how/page.tsx`, `src/components/ai/pilot-flow.tsx` (add `ReadAloudFlow`), `src/app/admin/ai/(tabs)/page.tsx`
- Test: `tests/unit/ai.test.ts` (validation of the voice choice)

**Interfaces:**
- Consumes: `VOICES`, `voiceConfigFor`, `readAloudEstimate` from Tasks 1 and 3.
- Produces:
  - `POST /api/admin/ai/control {voice:string|null}` returns 204. An unknown voice gives 400 "Choose one of the listed voices."
  - `setVoiceChoice(pool,actor,body)`

- [ ] Test: `setVoiceChoice` validation. `'cedar'` passes, `'onyx'` throws a 400, and `null` resets.
- [ ] Models tab: add a separate `VoicePicker` form below `ModelPicker`, in the same CSS classes. Its legend is "Read-aloud voice", with the subtitle "Reads lessons aloud with `<model>`".
  - Show a radio per voice. `cedar` and `marin` are tagged "Recommended".
  - Under the list, show "About $X for a 3-minute lesson" (from `readAloudEstimate` on 450 words), or "Free with the fake voice".
  - Add a reset to the deployment default. Show the status with `role="status"`.
- [ ] How it works tab: `ReadAloudFlow({model,voice,fake})`, using the existing `phases` renderer, with these steps:
  1. **Write the script** (`m.text`): written with the lesson details, as plain spoken text.
  2. **Generate audio** (Admin, in Lesson Studio): after a cost check against this month's budget.
  3. **Clean the script** (Entrello): words in brackets from older scripts are removed, and `[pause]` becomes a pause.
  4. **Read it aloud** (`${model}, ${voice}`): lively and playful, word for word.
  5. **Check the reading** (Entrello): compares the transcript with the script. The stop text is "A big difference shows a warning in the studio."
  6. **Families listen** (Lesson page): once the lesson is published and the audio matches the saved script.
- [ ] Overview: append ` · read-aloud {model} ({voice})` to the `ai-config` line, before "Change models".
- [ ] Run `npm test` and `npm run typecheck`. They should pass. Commit.

### Task 5: Prompts, studio text, fake narration and docs

**Files:**
- Modify:
  - `src/features/ai/input.ts:206-211` (`defaultNarrationRules`)
  - `src/server/ai/prompt-catalogue.ts:32` (help text)
  - `src/server/ai/fake.ts:7-9`
  - `src/components/studio/read-aloud-panel.tsx`
  - `src/app/admin/lessons/[id]/page.tsx:22`
  - `.env.example:55-62`
  - `docs/architecture/01-system-architecture.md`, `03-ai-generation.md`, `04-aws-deployment-plan.md` (ElevenLabs → OpenAI Realtime)
- Test: `tests/unit/voice.test.ts` (prompt case)

- [ ] Test: both systems contain "read-aloud script" and "…", and do not contain `[whispers]` or `ElevenLabs`.
- [ ] Narration rules: replace the two tag bullets with this text: "Write plain spoken words only: never use square brackets or stage directions. Use an ellipsis (…) for a breath or a moment to think, and CAPITALS on a single word for emphasis, now and then."
  - Help text: "How the read-aloud script is written to be spoken aloud. Used wherever lesson details are written."
- [ ] Studio panel:
  - Change the voice prop to `{problem,estimate:number,fake,voice:string}`.
  - The confirm reads "It costs about $X with OpenAI (voice `<voice>`). It counts toward this month's AI budget."
  - Help text: "Write it as it should be spoken. Words in [brackets] from older scripts are skipped. An ellipsis (…) adds a pause; CAPITALS add emphasis."
  - Show the mismatch warning next to the player: "The voice may not have read the script word for word. Listen before publishing."
  - The page computes `estimate` with `readAloudEstimate(savedScript)` on the server. Pass the number, not the prices.
- [ ] Run `npm run check`, which covers lint, typecheck and unit tests. It should pass. Commit.

### Task 6: Verify in the app

- [ ] Run `npm run test:integration`. It should pass.
- [ ] Start the dev server with the fake provider (`VOICE_PROVIDER=fake`). In the studio, generate audio for a lesson and check the player, the How tab, the Models picker and the Overview line.
- [ ] Unset `VOICE_PROVIDER`. With the real key, generate one lesson (about $0.15) and listen.
  - Check that the MP3 plays on the lesson page.
  - Check that a `read_aloud_charge` row exists.
  - Check that the month spend went up.
