# 拾い語

Personal Japanese-learning and interview-practice app (code name `hiroigo`). Slice S0 is the shell and sign-in. Slice S1 adds cards, dedupe, and browser read-aloud. Slice S2 adds `/analyze`: paste Japanese, get a Traditional Chinese breakdown and suggested cards, then save the ones you check. S2.5 adds the 就活 bank, AI answer rewrites, and reading history. FSRS comes later.

## Documentation

- Product spec (source of truth): [docs/product/spec.md](docs/product/spec.md)
- Slice index: [docs/product/slices/README.md](docs/product/slices/README.md)
- Agent instructions: [AGENTS.md](AGENTS.md)
- Auth, AI, TTS, and Workers: [docs/auth.md](docs/auth.md), [docs/ai.md](docs/ai.md), [docs/tts.md](docs/tts.md), [docs/cloudflare.md](docs/cloudflare.md)

## Parker 待辦

只列需要你親自處理的事。

- [x] 提供四個含媒體的 Anki 匯出檔，並確認 S3.5b 用本機腳本匯入。細節見 [docs/product/slices/anki-import.md](docs/product/slices/anki-import.md)。
- [ ] 檢視 [docs/product/slices/s3.md](docs/product/slices/s3.md) 與 [docs/product/slices/anki-import.md](docs/product/slices/anki-import.md) 裡尚未決定的問題。除非你提出不同意見，agent 會依文件中的建議預設實作。
- [ ] 在 Cloudflare 建立只限 `hiroigo-audio` bucket 的 R2 Object Read & Write API 權杖。
- [ ] 部署成功後，在自己的終端機執行正式環境 Anki 匯入。
- [ ] 部署 R1.5 後，在自己的終端機跑一次 `pnpm dict:import -- --production`。沿用 Anki 匯入的 Supabase 環境變數。
- [ ] 匯入後抽查 20 張卡片，比對單字、讀音、意思、例句與音檔。
- [ ] R1.6 Google 翻譯：在 Google Cloud 建專案、開啟計費、啟用 Cloud Translation API，建立只能呼叫 Cloud Translation API 的 API key，再執行 `pnpm exec wrangler secret put GOOGLE_TRANSLATE_API_KEY`。之後在正式站輸入字典查不到的詞，按「Google 翻譯」確認拿到繁體中文（R1.6 驗收 13）。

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

## Import Anki decks to production

After the deploy succeeds, run the import from the repo root in your own terminal. In the Cloudflare dashboard, open **R2 Object Storage**, choose **Manage** next to **API Tokens**, and create a token with **Object Read & Write** scoped to `hiroigo-audio`. Use its **Access Key ID** and **Secret Access Key** below. [Cloudflare R2 token setup](https://developers.cloudflare.com/r2/api/tokens/)

Replace the placeholders in your terminal and supply the email of your existing production account. The importer reads production credentials from the process environment. Keep them out of repo files.

```bash
export HIROIGO_PROD_SUPABASE_URL='https://<production-supabase-host>'
export HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY='<production-service-role-key>'
export HIROIGO_R2_ACCOUNT_ID='<cloudflare-account-id>'
export HIROIGO_R2_ACCESS_KEY_ID='<r2-access-key-id>'
export HIROIGO_R2_SECRET_ACCESS_KEY='<r2-secret-access-key>'
corepack pnpm@10.33.4 run anki:import -- --production --email '<email>' anki/*.apkg
```

Review the target hostname, account email, and per-deck counts. Type `import` and press Enter to start writing. Add `--dry-run` to view the plan only. If interrupted, rerun the same command with the same packages to resume. Afterward, spot-check 20 cards in the deployed app.

## Import the JMdict dictionary

With local Supabase running and the R1.5 migrations applied, run `pnpm dict:import` from the repo root. The script downloads the pinned English release to `.cache/jmdict/` and verifies its SHA-256. It upserts by JMdict sequence number, so interrupted imports can be rerun. A completed import with the same version and checksum is skipped.

After deploying R1.5, set `HIROIGO_PROD_SUPABASE_URL` and `HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY` in your terminal as for the Anki import. Run `pnpm dict:import -- --production`, review the host, version, entry count and database size, then type `import` to proceed. Allow roughly 100 MB for the entries and indexes.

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

| Variable                                  | Where                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                | Browser and server. Local API is `http://127.0.0.1:54321`.                              |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`    | Publishable (or legacy anon) key from `supabase status`. Safe to expose.                |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` | Local GoTrue, only if Google is enabled.                                                |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`    | Local GoTrue. Never put this in `NEXT_PUBLIC_*`.                                        |
| `E2E_SHELL_PREVIEW`                       | Playwright sets this to `1`. Do not set it in production.                               |
| `E2E_AI_FAKE`                             | Playwright sets this to `1`. Ignored when `NODE_ENV` is `production`.                   |
| `GEMINI_API_KEY`                          | Server only. Worker secret in production. See [docs/ai.md](docs/ai.md).                 |
| `GOOGLE_TRANSLATE_API_KEY`                | Server only. Worker secret in production. See [docs/cloudflare.md](docs/cloudflare.md). |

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
