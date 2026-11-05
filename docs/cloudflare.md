# Cloudflare Workers

NihonGo's Workers target is [vinext](https://vinext.dev), Cloudflare's recommended Next.js path as of August 2026. OpenNext stays documented for apps that are already on it. This repo is not.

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

Workers Builds only connects to GitHub and GitLab. This repo is on Cursor Origin, so deploys go through Wrangler in CI (`.github/workflows/ci.yml`, job `deploy-workers`).

```bash
pnpm deploy:workers
```

The script exits 0 without deploying when `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing. There is no Cloudflare account wired up in this repo yet.

### Account setup

1. Create a Cloudflare account and copy the account id into `CLOUDFLARE_ACCOUNT_ID` (dashboard overview, or `wrangler whoami` after login).
2. Create an API token, stored as `CLOUDFLARE_API_TOKEN`:
   - Account / Workers Scripts / Edit
   - Account / Account Settings / Read
   - Zone / Workers Routes / Edit, only if you attach a route on a zone you already have
3. Put the same token and account id in the CI secret store that runs `.github/workflows/ci.yml` (GitHub Actions secrets, or the Origin CI app once one is connected). Do not commit them.
4. Set Worker variables, not encrypted secrets, for the public Supabase values:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
5. In the Supabase cloud project, add `https://<your-host>/auth/callback` to the Auth redirect allow list. Google's OAuth client still uses the Supabase callback `https://<project-ref>.supabase.co/auth/v1/callback`. The app origin only has to be allowlisted by Supabase.
6. Do not buy a custom domain yet. The first deploy target is the `workers.dev` hostname Wrangler assigns. Set the WebAuthn relying party id to that bare host (for example `nihongo.<account>.workers.dev`) and the relying party origin to `https://` plus that host. A later move to a custom domain is a different relying party, so every passkey enrolled on `workers.dev` must be registered again.

## Worker size

Measured with `wrangler deploy --dry-run` against the vinext build (Wrangler 4.156.2):

- Worker upload: 2024.11 KiB uncompressed, **597.32 KiB gzip**
- Workers Free script limit: **3 MiB gzip** (3072 KiB). This build is about 19% of that
- Workers Paid script limit: 10 MiB gzip

Static assets (CSS, client chunks, icons, the service worker) are Workers Static Assets and are not part of that script limit. The dry run read 153 asset files separately.
