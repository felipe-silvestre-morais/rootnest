# Read-aloud with OpenAI — design

16 November 2026. Approved approach: replace ElevenLabs with OpenAI's `gpt-realtime-2.1-mini`.

## Why

Every AI lesson already has a read-aloud script, and the studio, S3 storage and lesson-page player were built for
ElevenLabs. We want OpenAI to read the scripts instead, using the existing `OPENAI_API_KEY`. OpenAI shuts down
`tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` on 6 January 2027. The replacement, `gpt-realtime-2.1-mini`, only runs on the
Realtime API (WebSocket), not `/v1/audio/speech`.

## Goals

- An admin clicks **Generate audio** in Lesson Studio. OpenAI reads the saved script in the **cedar** voice, in a
  **lively and playful** style. The MP3 is saved to S3 and plays on the lesson page, as it does today.
- ElevenLabs tags (`[warmly]`, `[pause]` …) are never sent. The 60 existing scripts work without being edited.
- New scripts are written as plain spoken text. ElevenLabs is removed from the code, settings and docs.
- The AI pilot shows and controls the voice. Audio spend counts toward the monthly AI budget.

## Non-goals

- Bulk generation. Audio stays one lesson at a time, from the studio.
- An editable voice-style prompt on the Prompts tab. That tab was not chosen, so the style lives in code with an
  environment setting to override it.
- Rewriting older scripts that break the current rules (for example "look at the big picture").

## Anti-goals

- Families hearing audio that doesn't match the script. The existing freshness rule stays.
- Losing local data. All changes are additive migrations; nothing is reset or reseeded.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Realtime API, `gpt-realtime-2.1-mini` (chosen)** | The supported path after January. Needs a WebSocket session and MP3 encoding on our side, and word-for-word reading isn't guaranteed, so we check the transcript. |
| `gpt-4o-mini-tts` on `/v1/audio/speech` | Simple and gives MP3 directly, but it shuts down on 6 January 2027. The user asked for the new model. |
| Keep ElevenLabs | Not wanted. |

## Design

### Script cleaning (`src/server/voice/spoken.ts`, pure, unit-tested)
- `[pause]` (any case) becomes `…`. Every other `[tag]` is removed.
- Collapse whitespace, and tidy any spaces left before punctuation.
- Keep ellipses and CAPITALS (OpenAI reads emphasis from context).
- The saved script is not changed. Cleaning happens only before sending.

### OpenAI provider (`src/server/voice/provider.ts`)
- Open `wss://api.openai.com/v1/realtime?model=<voice model>` using Node 24's built-in `WebSocket`, with a Bearer
  `OPENAI_API_KEY`.
- Send `session.update` with the output voice set to `cedar`, output audio as 24 kHz PCM, and output as audio only.
- Send `response.create` with the instructions: the style text, then *"Say exactly the following, word for word,
  adding nothing:"* and the cleaned script.
- Collect the `response.output_audio.delta` chunks, plus the transcript and token usage from `response.done`. Time
  out after `VOICE_TIMEOUT_MS`.
- Encode the PCM to MP3 (mono, 64 kbps or better) with a pure-JS encoder, since Lambda/containers may lack ffmpeg.
  The builder picks the library (e.g. `@breezystack/lamejs`) and pins an exact version.
- Errors map to clear `VoiceError` messages (bad key, rate limit, timeout), as now.
- The fake provider (a chime) stays for development and tests.

### Transcript check
- Compare the words in OpenAI's transcript with the cleaned script (lowercased, punctuation ignored). If more than
  about 5% of the words differ, the audio is saved anyway, and the studio shows: *"The voice may not have read the
  script word for word. Listen before publishing."*
- The warning is returned by the POST and stored in a new column `lesson_narration.audio_mismatch`, so it still
  shows after a reload.

### Cost and budget
- Cost comes from the reported usage: audio output tokens × $20/M, plus text input tokens × $0.60/M. Before the
  call, an estimate (from the script length) is checked against the monthly budget. If it would go over, stop with
  *"This month's AI budget is used up."*
- New table `read_aloud_charge` (revision_id, provider, model, voice, cost_usd, created_by, created_at) records
  every generation, including ones later replaced. `ai_month_spend()` is redefined to add it, following the
  `blog_ai_draft` precedent. So the Overview's "This month" includes audio.
- Prices come from `AI_PRICING_JSON` / `DEFAULT_PRICES` like the other models (add `gpt-realtime-2.1-mini`).

### Configuration (`src/config/voice.ts`)
- `VOICE_PROVIDER` = `openai` | `fake`. In development it's fake until `OPENAI_API_KEY` is set (it already is).
- `VOICE_MODEL` (default `gpt-realtime-2.1-mini`), `VOICE_NAME` (default `cedar`), `VOICE_STYLE` (optional
  override of the built-in lively, playful instruction), `VOICE_TIMEOUT_MS`.
- Remove `ELEVENLABS_*` and `VOICE_USD_PER_1K_CHARS`. Update `.env.example` and `docs/architecture/*`.

### AI pilot
- **Models tab:** a new "Read-aloud voice" section showing the model (`gpt-realtime-2.1-mini`) and a voice picker
  (alloy, ash, ballad, coral, echo, sage, shimmer, verse, marin, cedar; cedar tagged Recommended), with a note and
  the cost of a typical 3-minute lesson. Saved to new `ai_pilot_control.voice_name` / `voice_model` columns,
  falling back to the environment defaults. Generation uses the saved choice.
- **How it works tab:** a new "Read-aloud" flow, with these steps:
  1. The script is written with the lesson details.
  2. An admin clicks Generate audio in Lesson Studio, after a cost check against the budget.
  3. Tags are removed.
  4. `<model>` reads it in `<voice>`.
  5. The transcript is checked.
  6. The MP3 is saved and families hear it once the lesson is published and the audio matches the script.
- **Overview:** the status line adds `· read-aloud <model> (<voice>)`.
- **Prompts tab:** no new prompt. The existing "Read-aloud rules" default and help text drop ElevenLabs (see below).

### New-script rules (`defaultNarrationRules`, fake provider)
- Replace the tag paragraphs: plain spoken text, `…` for a pause, CAPITALS on a single word for emphasis, and no
  square brackets at all. The help text becomes "How the read-aloud script is written to be spoken aloud." No saved
  override exists in the database, so this takes effect at once.
- `fakeNarration` drops its tags. The word count in `details.ts` keeps stripping brackets, which is harmless.

### Studio
- The help text under the script says bracketed words from older scripts are skipped, `…` adds a pause, and
  CAPITALS add emphasis.
- The cost line uses the new estimate ("about $0.0X with OpenAI").
- The mismatch warning shows next to the player.

## Left to the builder
- Exact MP3 library and bitrate; the exact mismatch threshold (about 5%); the exact wording of the style instruction
  (starting from "a lively, playful primary-school teacher talking to a child aged 5–9: bright, expressive,
  smiling voice, a lively but clear pace, real pauses after questions").
- Tests: unit tests for cleaning, the transcript check, cost and config; provider tests against a fake WebSocket
  server; and updated existing voice-service and studio tests.
- Verify in the app with the fake provider, then one real generation on a local lesson (about $0.05) to listen to
  cedar.
