# 拾い語

Personal Japanese-learning and interview-practice app (code name `hiroigo`). Slice S0 is the shell and sign-in. Slice S1 adds cards, dedupe, and browser read-aloud. Slice S2 adds `/analyze`: paste Japanese, get a Traditional Chinese breakdown and suggested cards, then save the ones you check. S2.5 adds the 就活 bank, AI answer rewrites, and reading history. FSRS comes later.

## Documentation

- Product spec (source of truth): [docs/product/spec.md](docs/product/spec.md)
- Slice index: [docs/product/slices/README.md](docs/product/slices/README.md)
- Agent instructions: [AGENTS.md](AGENTS.md)
- Auth, AI, TTS, and Workers: [docs/auth.md](docs/auth.md), [docs/ai.md](docs/ai.md), [docs/tts.md](docs/tts.md), [docs/cloudflare.md](docs/cloudflare.md)

## Parker 待辦

只列需要你親自處理的事。

- [ ] 合併任何 PR 之前，先到 [Supabase 後台](https://supabase.com/dashboard/project/qwmirkerbtnabxylqkqv) 恢復已暫停的正式專案（ref `qwmirkerbtnabxylqkqv`）。否則 `main` 的自動部署會在 migration 那一步失敗，正式網站也連不到資料庫。
- [ ] 依序合併：[PR #11](https://github.com/Parkerhiphop/hiroigo/pull/11)（S3 / S3.5 規格與線稿）→ [PR #12](https://github.com/Parkerhiphop/hiroigo/pull/12)（S3a 線上 FSRS 複習與查詢次數）→ 接在 #12 之上的 S3.5d 本機優先句子分析 PR（進行中）。每合併一次，到 [Actions](https://github.com/Parkerhiphop/hiroigo/actions) 確認部署是否成功。
- [ ] 提供 Anki 資料：先匯出一份不含媒體、但含複習排程的 `.apkg`，供格式分析（S3.5a）；之後再提供含媒體的完整匯出，供實際匯入（S3.5b）。也請決定匯入腳本要在本機跑，還是從 Google Drive 讀檔。細節見 [docs/product/slices/anki-import.md](docs/product/slices/anki-import.md)。
- [ ] 檢視並合併 Next.js 16.5.0 安全性升級：[PR #14](https://github.com/Parkerhiphop/hiroigo/pull/14)。和 #12 會在 `pnpm-lock.yaml` 衝突，保留兩邊的 `package.json` 修改後重跑 `pnpm install`。
- [ ] 檢視 [docs/product/slices/s3.md](docs/product/slices/s3.md) 與 [docs/product/slices/anki-import.md](docs/product/slices/anki-import.md) 裡尚未決定的問題。除非你提出不同意見，agent 會依文件中的建議預設實作。

## Stack

- Next.js App Router, TypeScript (strict), Tailwind CSS, shadcn/ui
- Supabase (Postgres, Auth, Storage) as the only backend
- Next.js proxy and Route Handlers for the server
- Vitest and Playwright

## Prerequisites

- Node.js 22+
- pnpm 10 (this repo pins `packageManager`)
- Docker, for the local Supabase stack

The Supabase CLI is a dev dependency. Use `pnpm exec supabase` if it is not on your PATH.

## Setup

```bash
pnpm install
pnpm exec supabase start
pnpm env:local
pnpm dev
```

The app listens on [http://localhost:3847](http://localhost:3847). An unsigned visit redirects to `/sign-in`.

`pnpm env:local` reads `supabase status -o env` and writes `.env.local`. You can also copy [`.env.example`](.env.example) and paste the URL and publishable key yourself.

Stop the stack with `pnpm exec supabase stop`.

`pnpm db:start` runs the same start, and on Linux it first corrects a Docker packet-filter bug that otherwise makes schema init time out (see below).

### If `supabase start` fails with DbSetupError

The log looks like a Realtime or Storage migrator timing out after about 15 seconds (`DBConnection.ConnectionError` or `timeout expired` from `node-pg`), then the CLI deletes the stack. Postgres was up. The other containers could not open a TCP connection to it.

On some Linux Docker installs, `iptables-legacy` still has `FORWARD` policy `DROP` and only accepts the `docker0` bridge. Supabase uses its own bridge, so those packets are dropped. Docker Desktop on macOS does not have this table. Fix it, then start again:

```bash
sudo iptables-legacy -P FORWARD ACCEPT
pnpm exec supabase start
```

`pnpm db:start` applies that change when `sudo -n` works and the policy is `DROP`.

### Local mail

Magic-link messages are not delivered to a real inbox. Open the local mail UI at [http://127.0.0.1:54324](http://127.0.0.1:54324) and follow the link. The sign-in page shows that URL in development.

### Passkeys locally

Passkeys are enabled in `supabase/config.toml` for relying party `localhost` and origin `http://localhost:3847`. Open the app at `http://localhost:3847`, not `http://127.0.0.1:3847`. A passkey registered here will not work on a deployed domain. See [docs/auth.md](docs/auth.md).

### Google locally

The Google button calls Supabase OAuth. The provider is off until you add credentials:

1. Create an OAuth client in Google Cloud. Authorized redirect URI: `http://127.0.0.1:54321/auth/v1/callback`.
2. Export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`.
3. Set `[auth.external.google] enabled = true` in `supabase/config.toml`.
4. `pnpm exec supabase stop && pnpm exec supabase start`.

`skip_nonce_check` is already true, which the local Google flow needs.

## Scripts

| Script                              | What it does                                                   |
| ----------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                          | Dev server on port 3847                                        |
| `pnpm build` / `pnpm start`         | Production build and server                                    |
| `pnpm lint`                         | ESLint                                                         |
| `pnpm format` / `pnpm format:check` | Prettier                                                       |
| `pnpm typecheck`                    | `tsc --noEmit`                                                 |
| `pnpm test`                         | Vitest                                                         |
| `pnpm test:e2e`                     | Playwright smoke                                               |
| `pnpm check`                        | Lint, format, types, unit tests                                |
| `pnpm db:start` / `pnpm db:stop`    | Local Supabase (`db:start` also fixes Linux Docker forwarding) |
| `pnpm db:types`                     | Regenerate `src/lib/supabase/database.types.ts`                |
| `pnpm env:local`                    | Write `.env.local` from `supabase status`                      |
| `pnpm test:db`                      | pgTAP against the local database                               |
| `pnpm ai:fixtures`                  | Run the analyze fixtures against Gemini when the key is set    |

## Environment

| Variable                                  | Where                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`                | Browser and server. Local API is `http://127.0.0.1:54321`.               |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`    | Publishable (or legacy anon) key from `supabase status`. Safe to expose. |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` | Local GoTrue, only if Google is enabled.                                 |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`    | Local GoTrue. Never put this in `NEXT_PUBLIC_*`.                         |
| `E2E_SHELL_PREVIEW`                       | Playwright sets this to `1`. Do not set it in production.                |
| `E2E_AI_FAKE`                             | Playwright sets this to `1`. Ignored when `NODE_ENV` is `production`.    |
| `GEMINI_API_KEY`                          | Server only. Worker secret in production. See [docs/ai.md](docs/ai.md).  |

AI and TTS keys stay server-only. Do not prefix them with `NEXT_PUBLIC_`.

## Tests

```bash
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright starts the dev server itself. The smoke test checks the redirect, the sign-in controls, the 拾い語 wordmark, and the shell. Card and read-aloud tests sign in through local mail, so they need the stack. The shell preview route `/e2e/shell` answers only when `E2E_SHELL_PREVIEW=1` and `NODE_ENV` is not `production`.

With the local stack up, `pnpm test:db` runs the pgTAP checks in `supabase/tests`: the signup trigger inserts a profile and a default deck, a user can read only their own rows, `anon` has no grant, and a duplicate card key is rejected. `pnpm test:e2e` signs in through the local mail UI for the card and read-aloud flows, so the stack has to be running and `pnpm env:local` has to have written `.env.local`.

## Cloudflare Workers

The app can run on Cloudflare Workers through vinext, in addition to `next dev`. Comparison, the auth-guard choice, passkey host rules, and the account setup are in [docs/cloudflare.md](docs/cloudflare.md).

```bash
pnpm build:vinext
pnpm preview:workers   # workerd on http://127.0.0.1:8787
pnpm test:workers      # Playwright smoke against that preview
pnpm deploy:workers    # wrangler deploy, or a no-op when Cloudflare credentials are unset
```

`pnpm dev` is unchanged. A measured production Worker script is about 597 KiB gzip, under the Workers Free 3 MiB limit.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests and on pushes to `main`. Every job uses Node.js 22.

- Lint, format, typecheck, and Vitest
- Local Supabase, then pgTAP and Playwright
- A vinext build and the Workers preview smoke test

A push to `main` deploys only after those three jobs pass. The deploy job applies Supabase migrations with `supabase db push` (already-applied versions are skipped), then builds and runs `wrangler deploy`. Secrets stay in GitHub Actions. The public Supabase URL and publishable key are in `wrangler.jsonc`. Token types and the variable list are in [docs/cloudflare.md](docs/cloudflare.md).

## What you set up by hand

The cloud Supabase project is `qwmirkerbtnabxylqkqv`. CI applies `supabase/migrations` on push to `main`. It does not change Auth settings.

- **GitHub Actions:** secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, and `CLOUDFLARE_API_TOKEN`, plus variable `CLOUDFLARE_ACCOUNT_ID`. See [docs/cloudflare.md](docs/cloudflare.md) for the token type and permissions.
- **Supabase Auth:** allow `https://hiroigo.parkerhiphop027.workers.dev/auth/callback`, enable passkeys with relying-party id `hiroigo.parkerhiphop027.workers.dev` (see [docs/auth.md](docs/auth.md)), and turn on Google with callback `https://qwmirkerbtnabxylqkqv.supabase.co/auth/v1/callback`.
- **Google Cloud:** separate OAuth clients for local and production if the redirect URIs differ.

## Slice S0

In: app shell, PWA install basics, profiles table with RLS, magic link, Google OAuth, passkeys, protected routes, tests, CI, docs.

Out: cards, dictionary, AI calls, FSRS, TTS, furigana, the interview module, offline review, and creating the Vercel or Supabase cloud projects.

## Slice S1

In: `deck`, `card`, and `card_context` with RLS and explicit grants, a default deck on signup, dedupe keys, the card library and add form, browser speech for cards, and a 朗讀 page that speaks one sentence at a time.

Out: AI suggestions, JMdict lookup, FSRS review, cloud TTS, and per-PR preview deployments.

## Slice S1.5

In: Gemini TTS behind `TtsProvider`, private R2 clips (`audio_clip`), replay without generating again, browser-speech fallback, a daily character cap, and a sample script.

Out: making Chirp 3 HD the default, streaming TTS, offline audio in the service worker, and S2's parser. `usage_event` is created only when that table is still missing.

The provider, bucket, and sample command are in [docs/tts.md](docs/tts.md).
