# Cloud TTS

Cards and 朗讀 call `TtsProvider.speak(text, { rate })`. `createCloudTts` tries a stored clip first and, if that fails, uses browser speech (`ja-JP`) and shows which one is playing.

Playback speed is `HTMLMediaElement.playbackRate`. It is not sent to the provider, so changing speed does not generate another file. The object key still includes a synthesis speed, and that value is fixed at `1`.

## Provider

Default: **Gemini 3.8 Flash-Lite TTS** (`gemini-3.8-flash-lite-tts`), voice `Kore`.

- Model: <https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-lite-tts>
- Request: <https://ai.google.dev/gemini-api/docs/speech-generation>
- Pricing (standard, through 31 Dec 2026): <https://ai.google.dev/gemini-api/docs/pricing> — input text $0.50 / 1M tokens, output audio $6 / 1M tokens, 25 audio tokens per second
- Auth: `x-goog-api-key: $GEMINI_API_KEY` on `POST https://generativelanguage.googleapis.com/v1beta/interactions`
- Unary output is WAV (`audio/wav`, 24 kHz, mono, 16-bit PCM) with a RIFF header
- Japanese and English are both listed languages. The model reads the transcript verbatim, so one sentence can mix them (a 就活 line that says “Kafka”). The docs do not add a separate code-switching flag. Style goes in `speech_metadata`, not in the sentence, or it would be spoken aloud.

If the response is headerless PCM (`audio/l16`, the streaming default), the server prepends a 44-byte RIFF/WAVE header at 24 kHz, 16-bit, mono, and stores `audio/wav`. A WASM Opus or MP3 encoder is not used. Encoding a sentence costs more CPU than the [Workers Free limit of 10 ms per request](https://developers.cloudflare.com/workers/platform/limits/), and the usual WASM builds are large next to this Worker. WAV is what the browser plays.

At 24 kHz, 16-bit, mono the audio is `24,000 × 2 = 48,000` bytes per second (about 48 KB/s), plus a 44-byte header. [R2's free tier](https://developers.cloudflare.com/r2/pricing/) includes 10 GB-month of Standard storage. That holds about 58 hours of these clips: `10,000,000,000 / 48,000 / 3,600 ≈ 57.9`.

`TTS_MODEL` and `TTS_VOICE` override the Gemini model id and voice. The stored `audio_clip.model` is that id, so a model change does not reuse old clips. Changing `GEMINI_TTS_STYLE` in code without changing the model id would reuse clips spoken in the old style.

### Chirp 3 HD (not the default)

<https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd>

- Voice id shape: `<locale>-Chirp3-HD-<name>`, for example `ja-JP-Chirp3-HD-Kore`. The model id we store is `chirp-3-hd`.
- Auth: `Authorization: Bearer` from Application Default Credentials (`GOOGLE_TTS_ACCESS_TOKEN`). `GOOGLE_TTS_API_KEY` is used only when the bearer token is absent.
- `POST https://texttospeech.googleapis.com/v1/text:synthesize` with `audioEncoding: MP3`. MP3 is stored as-is.
- Chirp 3 HD does not accept a speaking rate, SSML, or A-law. A voice is one locale. The docs do not say a `ja-JP` voice will pronounce embedded English, so mixed 就活 scripts stay on Gemini.
- Select it with `TTS_PROVIDER=chirp3`. That setting does not fall through to Gemini.

`TTS_PROVIDER=fake` or the request header `x-tts-provider: fake` returns a tiny WAV and never calls a network. Both require `TTS_ALLOW_FAKE=1` and `NODE_ENV` other than `production`. Playwright sets that. CI does not have a real key. The same gate accepts `x-tts-char-cap` (a non-negative integer) so a test can pretend the daily cap is already small. Production ignores that header.

## Storage

| Piece       | Value                                                       |
| ----------- | ----------------------------------------------------------- |
| Binding     | `AUDIO`                                                     |
| Bucket      | `hiroigo-audio` (private)                                   |
| Key         | `{user_id}/{sha256}.wav` or `.mp3`                          |
| Hash input  | version, normalized text, voice, model, synthesis speed `1` |
| `text_hash` | SHA-256 of the normalized text only                         |
| Unique row  | `(user_id, text_hash, voice, model)`                        |

Normalization is NFC, trim, and collapsed whitespace. The same sentence from two users is two objects.

Create the bucket once:

```bash
pnpm exec wrangler r2 bucket create hiroigo-audio
```

`next dev` has no R2 binding. Outside production it writes the same keys under the temp directory `hiroigo-audio`. Production without the binding refuses to generate and the player falls back to browser speech.

`GET /api/tts/audio/:id` loads the row with the user-scoped Supabase client (`getClaims()`, RLS) and then reads that `r2_key`. Another user's id is a 404. The handler also refuses a key that does not start with `{user_id}/`. It uses the key extension for the media type.

The local Anki importer uses the same file bucket and stores audio by content hash. A card or example with an explicit clip link plays through the GET endpoint without a synthesis request.

Generate once. The next play returns `synthesized: false`. **重新生成** sends `regenerate: true`, overwrites the object, and logs another usage row.

## Cost

Each successful generation inserts `usage_event` (`id`, `user_id`, `kind`, `provider`, `model`, `input_tokens`, `output_tokens`, `est_cost`, `created_at`). For `kind = 'tts'`, `input_tokens` is the Unicode character count of the normalized sentence, and a missing duration is stored as `output_tokens = 0`. S2's migration `20261109120000` already created that table and only allows `kind = 'analyze'` and providers `gemini` and `fake`. `20261109130100` runs after it and only replaces those two checks so `tts` and `chirp3` are allowed too. It does not create the table or change columns. A failed insert is logged and does not fail the clip.

`DAILY_TTS_CHAR_CAP` in `src/lib/tts/limits.ts` is 20,000 characters per user per calendar day in `APP_TIME_ZONE` (`Asia/Tokyo`, defined once in `src/lib/time.ts`). The same constant formats the settings and passkey clocks. `TTS_DAILY_CHAR_CAP` overrides the character cap. The cap is checked before the provider is called. Playback of a stored clip does not count. If today's usage cannot be read, generation stops.

朗讀 shows the character count and asks for **開始生成** before **全部生成 AI 語音** runs.

## Sample clips

Not run in CI. With a key:

```bash
GEMINI_API_KEY=... pnpm tts:samples -- --out artifacts/tts-samples
```

Ten mixed Japanese/English lines, including a 就活 self-introduction that says Kafka, React, and AWS, are written as WAV plus `manifest.json`. The script prints the character count first and never prints the key.

## Fallback

| Condition                      | What the player shows                      |
| ------------------------------ | ------------------------------------------ |
| Clip played                    | 正在使用 AI 語音。                         |
| Offline                        | 目前離線，改用瀏覽器語音。                 |
| No key, or storage unavailable | 雲端語音無法使用，改用瀏覽器語音。         |
| Daily cap                      | 已達今日 AI 語音字數上限，改用瀏覽器語音。 |
| Provider or playback error     | AI 語音產生失敗，改用瀏覽器語音。          |

A clip that was stored earlier still plays when the key is later removed. Offline playback of stored audio is out of scope (that belongs with S3).
