# AI

S2 adds `/analyze`. Parker pastes a word list, a sentence, or a short passage (Chinese or English mixed in is fine). The server asks Gemini for one JSON object: a Traditional Chinese analysis plus suggested cards. Nothing is saved until he checks cards and presses the button.

The browser never calls Gemini. The key is read on the server with `env["GEMINI_API_KEY"]` so the Workers build does not inline it. A missing key returns a Chinese error and does not insert a `source` or `usage_event` row.

## Model

Default model id: `gemini-3.5-flash-lite` (`src/lib/ai/model.ts`).

The slice spec named Gemini 3.1 Flash-Lite. As of the docs checked for this slice, that id is `gemini-3.1-flash-lite` and [the deprecations page](https://ai.google.dev/gemini-api/docs/deprecations) schedules it to shut down on 2027-05-07, with `gemini-3.5-flash-lite` as the replacement. [The pricing page](https://ai.google.dev/gemini-api/docs/pricing) lists the replacement as the current cost-efficient model. Standard paid text rates used for `est_cost`: **$0.30 / 1M input tokens**, **$2.50 / 1M output tokens** (thinking tokens count as output). The model list is [ai.google.dev/gemini-api/docs/models](https://ai.google.dev/gemini-api/docs/models).

Calls use `generateContent` with `responseMimeType: application/json` and `responseJsonSchema`. Zod checks the same shape. A validation failure retries once, with the issues in the second prompt. Each attempt inserts a `usage_event`, including a transport failure (token counts stay 0 when Google returns none). A `source` row is inserted only after Zod accepts the JSON. Batch save reads that stored JSON again; the browser only sends which indexes were checked.

Grammar suggestions and dedupe keys fold `〜わけにもいかない` / `〜わけにはいきません` onto `〜わけにはいかない`. A pattern with no leading `〜` stays a different card.

## Provider

`AiProvider` is the only call site. Tests and Playwright use `FakeAiProvider` when `E2E_AI_FAKE=1` and `NODE_ENV` is not `production`. The Worker build is production, so a leaked flag does not replace Gemini there.

## What Parker configures

1. A **paid** Gemini API key (AI Studio → billing on). Free-tier keys are not the target: paid tier is what keeps prompts out of Google's training, per the pricing page.
2. Worker secret `GEMINI_API_KEY`. Cloudflare dashboard → Workers → `hiroigo` → Settings → Variables and Secrets, or `pnpm exec wrangler secret put GEMINI_API_KEY`. Do not put it in `wrangler.jsonc`, GitHub, or `NEXT_PUBLIC_*`.

`secrets.required` is intentionally unset. Wrangler 4 fails `wrangler deploy` when a required secret is missing, and the main-branch deploy would go red until the dashboard secret exists. `wrangler dev` would only warn, but the deploy job is the one that ships. The analyze page reports the missing key instead.

Local `next dev` reads `GEMINI_API_KEY` from `.env.local` if you want a real call. Playwright does not.

## Fixture review

`tests` fixtures live in `src/lib/ai/fixtures.ts` (word lists, broken sentences, a short passage, 就活 answers, English and Chinese mixed in). They are not sent in CI.

```bash
GEMINI_API_KEY=... pnpm ai:fixtures
```

The script writes `tests/ai/outputs/` (gitignored). It exits 0 without a key. It exits 1 when a live response fails Zod, and still saves the raw body for review.

## 就活 rewrite and transcription

`/shukatsu` stores the interview bank in Postgres. AI 話稿修正 uses the same model, the same `generateContent` JSON schema plus Zod check, and the same envelope (`result` + `suggestedCards`). `suggestedCards` is always empty for this feature. A `source` row with `kind = 'interview'` is written only after Zod accepts the JSON. Nothing is saved onto the question until Parker edits the script and presses 填入.

Each rewrite logs `usage_event.kind = 'interview_rewrite'`. A validation retry logs a second row, same as analyze.

Voice input records in the browser with `MediaRecorder`, then `POST /api/interview/transcribe` sends the bytes to the same model. The model page lists audio as an input and text as the output: [gemini-3.5-flash-lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite). The generateContent audio guide accepts `audio/webm`, `audio/ogg`, `audio/wav`, `audio/mp3`, `audio/mpeg`, `audio/m4a`, `audio/aac`, `audio/flac`, `audio/opus`, and `audio/aiff`: [audio understanding](https://ai.google.dev/gemini-api/docs/generate-content/audio). Chrome's recorder emits `audio/webm`; Safari's `audio/mp4` is sent as the documented `audio/m4a`. Inline audio stays under the 20MB request limit; the route refuses anything over 8MB. Transcription is plain text, not the JSON envelope, and it logs `usage_event.kind = 'transcribe'`. It does not write a `source` row and it does not save a script.

Standard paid rates on the [pricing page](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) are the same for text and audio input: **$0.30 / 1M input tokens**, **$2.50 / 1M output tokens**. The response's token counts are what `est_cost` uses. The audio guide counts input audio as 32 tokens per second.

`E2E_AI_FAKE=1` outside production returns a fixed rewrite and a fixed transcript. Playwright sets that. No Gemini key is required in CI.

The key Parker already stores as the Worker secret `GEMINI_API_KEY` covers rewrite and transcription. No new secret.
