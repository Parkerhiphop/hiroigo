# NihonGo

Personal Japanese-learning and interview-practice app. Slice S0 is the shell and sign-in. Slice S1 adds cards, dedupe, and browser read-aloud. Lookup, FSRS, and the interview module come later.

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

## Environment

| Variable                                  | Where                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`                | Browser and server. Local API is `http://127.0.0.1:54321`.               |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`    | Publishable (or legacy anon) key from `supabase status`. Safe to expose. |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` | Local GoTrue, only if Google is enabled.                                 |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`    | Local GoTrue. Never put this in `NEXT_PUBLIC_*`.                         |
| `E2E_SHELL_PREVIEW`                       | Playwright sets this to `1`. Do not set it on Vercel.                    |

AI and TTS keys, when they exist, stay server-only. Do not prefix them with `NEXT_PUBLIC_`.

## Tests

```bash
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright starts the dev server itself. It does not need a running Supabase: the smoke test checks the redirect, the sign-in controls, and the shell. The shell preview route `/e2e/shell` answers only when `E2E_SHELL_PREVIEW=1` and `NODE_ENV` is not `production`.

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

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs lint, format, typecheck, Vitest, and Playwright.

This repository is hosted on Origin. Origin's own runner reads `origin.ci.ts`, and Cursor has not published a schema for that file, so this repo does not invent one. Origin-hosted repos run GitHub Actions workflows through the Depot or Buildkite app (connect either in the repo's Apps tab). A GitHub mirror runs the same workflow on GitHub.

## What you set up by hand

S0 does not create a cloud project.

- **Supabase cloud:** new project, run the migrations, set the same Auth redirect URLs for the deployed origin, enable passkeys with a stable relying-party id (see [docs/auth.md](docs/auth.md)), and turn on Google with the production callback `https://<project-ref>.supabase.co/auth/v1/callback`.
- **Vercel:** import the repo, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for production and preview. Per-PR previews need those env vars too. Do not set `E2E_SHELL_PREVIEW`.
- **Google Cloud:** separate OAuth clients for local and production if the redirect URIs differ.

## Slice S0

In: app shell, PWA install basics, profiles table with RLS, magic link, Google OAuth, passkeys, protected routes, tests, CI, docs.

Out: cards, dictionary, AI calls, FSRS, TTS, furigana, the interview module, offline review, and creating the Vercel or Supabase cloud projects.

## Slice S1

In: `deck`, `card`, and `card_context` with RLS and explicit grants, a default deck on signup, dedupe keys, the card library and add form, browser speech for cards, and a 朗讀 page that speaks one sentence at a time.

Out: AI suggestions, JMdict lookup, FSRS review, cloud TTS, and per-PR preview deployments.
