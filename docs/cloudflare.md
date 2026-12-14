# Cloudflare Workers

拾い語 (Worker name `hiroigo`) runs on [vinext](https://vinext.dev), Cloudflare's recommended Next.js path as of August 2026. OpenNext stays documented for apps that are already on it. This repo is not.

## Why vinext

|                                     | vinext                                                                                                             | `@opennextjs/cloudflare`                                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare's current recommendation | Default for new Next.js apps                                                                                       | Keep an existing OpenNext app until it can move                                                                                                                                                                         |
| How it runs                         | Reimplements the Next.js API on Vite, then workerd                                                                 | Adapts `next build` output                                                                                                                                                                                              |
| `src/proxy.ts`                      | Supported (`middleware.ts` and `proxy.ts`)                                                                         | Not supported. Next.js 16 `proxy` is Node.js middleware, and OpenNext rejects that. `proxy.ts` cannot opt into the Edge runtime. Support is planned on the separate Adapters API, not in the current Cloudflare adapter |
| This codebase (`vinext check`)      | 95%. Imports and `src/proxy.ts` are supported. `cacheComponents` is partial. `turbopack.rules` loaders are ignored | Would require replacing `src/proxy.ts` with deprecated `middleware.ts` to build at all                                                                                                                                  |

The auth guard stays `src/proxy.ts`. It still calls `getClaims()` and applies the same redirect rules. Vinext runs that file inside the Worker. `run_worker_first` sends every request except `/_next/static` through the Worker first, so the guard still sees navigations. `public/sw.js`, the manifest, and icons are excluded by the matcher and then served from Workers Static Assets.

`cacheComponents` stays on. Vinext's support is incomplete compared with Next.js, but the settings page (the route that reads cookies) rendered the signed-in profile under `wrangler dev`. Do not assume Partial Prerendering matches Vercel until a later check says so.

Supabase clients are created inside the request. Do not store one on a module-level variable. A Workers isolate reuses that scope across requests.

## Local preview

```bash
pnpm build:vinext
pnpm preview:workers   # http://127.0.0.1:8787
pnpm test:workers      # builds, then Playwright against that preview
```

`pnpm dev` and `pnpm test:e2e` still use Next.js. The Workers preview is separate.

The magic-link redirect is the browser origin plus `/auth/callback`. Add that exact URL to `additional_redirect_urls` in `supabase/config.toml` (and the cloud project's Auth redirect allow list) before expecting the mail link to return to the preview. The local allow list already includes port 3847. A preview on another port needs its own entry.

Passkeys are bound to the relying party id. The local Supabase config uses `localhost`, so a passkey prompt only works at `http://localhost:<port>`, not `http://127.0.0.1`. A `*.workers.dev` hostname and a custom domain are different relying parties. Parker is not buying a custom domain for the first deploy, so that phase uses the `workers.dev` hostname and that host is the WebAuthn relying party id. Moving to a custom domain later invalidates those passkeys, and they have to be enrolled again.

## Deploy

GitHub Actions deploys on a push to `main`, and only after lint, types, Vitest, pgTAP, Playwright, and the Workers smoke test pass (`.github/workflows/ci.yml`, job `deploy`). That job links the cloud project and runs `supabase db push` before `pnpm deploy:workers`. Node.js 22 is required for vinext and Wrangler.

```bash
pnpm deploy:workers
```

Locally the script exits 0 without deploying when `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing. CI sets `DEPLOY_REQUIRED=1`, so a push to `main` fails instead of skipping when those values are absent.

`db push` writes applied versions to `supabase_migrations.schema_migrations` and skips them the next time. Running the job again does not re-execute migrations that already landed. The command does not load `supabase/seed.sql` (that needs `--include-seed`). `--skip-vault` keeps the step to SQL migrations.

### What CI reads

Public values stay in `wrangler.jsonc`. Do not put them in GitHub secrets.

`NEXT_PUBLIC_*` is compiled into the client and server bundles. vinext reads `process.env` while running `vite build` and replaces `process.env.NEXT_PUBLIC_SUPABASE_URL` with a string literal. A Worker `vars` entry is available only after the isolate starts, so a CI build that leaves those variables unset ships a client that reads them off `{}` and the sign-in form reports that Supabase is not configured. `vite.config.ts` fills any missing pair from `wrangler.jsonc` before that replacement. `pnpm deploy:workers` sets the same pair in the build environment so a developer's `.env.local` cannot publish the local API URL. `pnpm build:vinext` then refuses to finish unless `dist/client` contains both strings.

| Name                                   | Where                                                         | Value                                                     |
| -------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| Worker `name`                          | `wrangler.jsonc`                                              | `hiroigo` (`https://hiroigo.parkerhiphop027.workers.dev`) |
| `account_id`                           | `wrangler.jsonc`, and GitHub variable `CLOUDFLARE_ACCOUNT_ID` | `6436b844d6618e551264f85f8df9b03d`                        |
| `NEXT_PUBLIC_SUPABASE_URL`             | `wrangler.jsonc` `vars`, inlined at `vite build`              | `https://qwmirkerbtnabxylqkqv.supabase.co`                |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `wrangler.jsonc` `vars`, inlined at `vite build`              | the publishable key (`sb_publishable_…`)                  |
| Project ref                            | workflow env `SUPABASE_PROJECT_ID`                            | `qwmirkerbtnabxylqkqv`                                    |

GitHub Actions configuration Parker adds by hand:

1. Secret `SUPABASE_ACCESS_TOKEN`. A scoped personal access token (dashboard Access Tokens; scoped tokens start with `sbp_fc`), limited to project `qwmirkerbtnabxylqkqv`. `supabase link` on CLI 2.122.0 calls `getProject` and `getProjectApiKeys` with reveal, and its `--help` lists these as required: Project Settings Read (`project_admin_read`), API Keys Read (`api_gateway_keys_read`), and API Key Secrets Read (`api_gateway_keys_secret_read`). Do not use a legacy full-access token. `link` only stores the ref; it does not push `config.toml`.
2. Secret `SUPABASE_DB_PASSWORD`. The hosted project's database password (Project Settings → Database), the `postgres` role password. The CLI reads the env var `SUPABASE_DB_PASSWORD`. This is not an access token. With the password set, `db push` connects as that role; the CLI help says the token's `database_write` permission is for the path that does not pass a password.
3. Secret `CLOUDFLARE_API_TOKEN`. An account API token, not the Global API Key. Create it from Account API tokens, scoped to account `6436b844d6618e551264f85f8df9b03d` only. The Worker `hiroigo` does not exist yet, so the first `wrangler deploy` creates it. The Workers roles doc says creating a Worker requires **Admin** at the Workers product scope; **Editor** can deploy a Worker that already exists and cannot create one. The legacy template "Edit Cloudflare Workers" grants Workers Scripts Write, which that page maps to Editor and says still works until a deprecation notice, plus KV, R2, Tail, zone Workers Routes, Account Settings Read, User Details Read, and User Memberships Read. This Worker has no KV and no zone route. It does bind the private R2 bucket `hiroigo-audio` (binding `AUDIO`). Wrangler skips the account lookup when `account_id` is set. Create a custom token with Workers **Admin** (Workers product scope, this account only), Account Settings Read, and R2 permission for this account so deploy can attach the bucket. After `hiroigo` exists, a replacement token can drop to Editor on that Worker and keep the R2 permission.
4. Variable `CLOUDFLARE_ACCOUNT_ID` (a variable, not a secret): `6436b844d6618e551264f85f8df9b03d`. Wrangler reads `CLOUDFLARE_ACCOUNT_ID`. The same id is already `account_id` in `wrangler.jsonc`. Cloudflare's GitHub Actions guide stores it as a secret; the value is an account id, not a credential.
5. Worker secret `GEMINI_API_KEY` (Cloudflare dashboard → Workers → `hiroigo` → Settings → Variables and Secrets, or `wrangler secret put`). This is the paid Gemini API key, shared by AI 解析 and Cloud TTS. It is not a GitHub secret and it is not in `wrangler.jsonc`. It is also not listed under `secrets.required`: that check fails `wrangler deploy` when the secret is absent, which would fail the main-branch deploy before the key is saved. `wrangler dev` would only warn. See [ai.md](ai.md) and [tts.md](tts.md).
6. Worker secret `GOOGLE_TRANSLATE_API_KEY` (same place, or `pnpm exec wrangler secret put GOOGLE_TRANSLATE_API_KEY`). A Google Cloud API key restricted to the Cloud Translation API, used by the R1.6 manual card form. Optional: without it the 「Google 翻譯」 button reports a failure and manual cards still save. Not listed under `secrets.required` for the same reason as `GEMINI_API_KEY`.

### Audio bucket

Create the private bucket once, before the deploy that first ships the `AUDIO` binding. `wrangler dev` simulates the bucket locally; `wrangler deploy` does not create it.

```bash
pnpm exec wrangler r2 bucket create hiroigo-audio
```

The bucket stays private. The browser never receives an R2 URL. `GET /api/tts/audio/:id` checks the signed-in user against `audio_clip` and only then reads the object. Object keys start with `{user_id}/`.

For a local Workers preview that should call Gemini, put the key in `.dev.vars` (gitignored):

```bash
printf '%s\n' 'GEMINI_API_KEY=replace-me' >> .dev.vars
pnpm exec wrangler secret put GEMINI_API_KEY
```

`wrangler secret put` is the production step. `.dev.vars` is only for `wrangler dev`.

### After the first deploy

1. In the Supabase cloud project, add `https://hiroigo.parkerhiphop027.workers.dev/auth/callback` to the Auth redirect allow list. Google's OAuth client still uses `https://qwmirkerbtnabxylqkqv.supabase.co/auth/v1/callback`.
2. Do not buy a custom domain yet. Set the WebAuthn relying party id to `hiroigo.parkerhiphop027.workers.dev` and the relying party origin to `https://hiroigo.parkerhiphop027.workers.dev`. Local `supabase/config.toml` keeps `rp_id = "localhost"`; changing that invalidates local passkeys. A later custom domain is a different relying party, so passkeys enrolled on `workers.dev` have to be registered again. The passkey display name users see is 拾い語.

## Worker size

Measured with `wrangler deploy --dry-run` against the vinext build (Wrangler 4.156.2):

- Worker upload: 2024.11 KiB uncompressed, **597.32 KiB gzip**
- Workers Free script limit: **3 MiB gzip** (3072 KiB). This build is about 19% of that
- Workers Paid script limit: 10 MiB gzip

Static assets (CSS, client chunks, icons, the service worker) are Workers Static Assets and are not part of that script limit. The dry run read 153 asset files separately.
