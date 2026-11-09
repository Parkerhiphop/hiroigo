<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 拾い語 agent guide

拾い語 (code name `hiroigo`) is a personal Japanese-learning and interview-practice PWA. The owner reviews the diff. Write code, comments, and docs in English. UI copy is Traditional Chinese (zh-Hant).

## Stack

- Next.js App Router (this repo is on Next.js 16) + TypeScript strict + Tailwind + shadcn/ui
- Supabase is the only backend: Postgres, Auth, Storage
- Server code is Route Handlers, Server Actions, and `src/proxy.ts` (Next.js 16 renamed middleware to proxy). Keep that file. Vinext runs it on Workers. Do not rename it to `middleware.ts` to satisfy OpenNext
- Workers deploy path is vinext + Wrangler. See `docs/cloudflare.md`. OpenNext does not run this `proxy.ts`
- Create a Supabase server client inside each request. Never cache one in module scope
- Tests: Vitest for units, Playwright for the browser and the Workers preview
- Package manager: pnpm

## Commands

```bash
pnpm dev              # http://localhost:3847
pnpm check            # lint, format, typecheck, unit tests
pnpm test:e2e         # Playwright; it starts the dev server
pnpm db:start         # local Supabase; fixes a Linux iptables forward drop first
pnpm env:local        # writes .env.local from supabase status
pnpm test:db          # pgTAP: profile trigger and RLS, requires the stack
pnpm db:types         # regenerate database types while the stack is up
pnpm build:vinext     # Workers bundle
pnpm preview:workers  # wrangler dev on http://127.0.0.1:8787
pnpm test:workers     # rebuilds, then Playwright against workerd
pnpm deploy:workers   # wrangler deploy, skips when Cloudflare env is missing
```

All of `pnpm check` and `pnpm test:e2e` must be green before handing work back. Do not leave a failing lint, typecheck, or test for the owner to notice.

## Tests first

For a behavior change, add or update the failing test before the implementation. Unit-test pure rules (auth redirects, RLS invariants, parsers). Use Playwright when the change is something a person sees or a redirect they hit.

## Folder conventions

- `src/app/` routes. The signed-in shell is the `(app)` group. `/sign-in` and `/auth/callback` stay outside it.
- `src/components/ui/` shadcn primitives. Don't hand-roll buttons and inputs.
- `src/components/` feature components.
- `src/lib/supabase/` env, browser client, server client, generated `database.types.ts`.
- `src/lib/auth/` redirect rules and server actions.
- `supabase/migrations/` checked-in SQL. One change per migration, never edit a migration that has already been applied somewhere.
- `e2e/` Playwright. `src/**/*.test.ts` Vitest.
- `public/sw.js` is the service worker. S0 does not cache. Offline review belongs in S3, in that fetch listener.

## Data rules

- Every user-owned table has `user_id uuid not null references auth.users(id) on delete cascade` and RLS enabled in the same migration.
- Policies use `user_id = (select auth.uid())` for `authenticated` only. No policy for `anon`.
- `public.profiles` is the exception: its primary key `id` is the auth user id, and the policy is `id = (select auth.uid())`.
- Storage object keys, when a bucket exists, start with `{user_id}/`.
- AI, TTS, and other provider secrets are read only on the server. Never `NEXT_PUBLIC_` them, never send them to the client, never log them.

## Auth

Read `docs/auth.md` before changing sign-in. Identity checks on the server use `getClaims()`, not `getSession()`. Passkeys are Supabase Auth's, not a table we invent. Don't change `rp_id` casually; it invalidates enrolled passkeys.

`/e2e/shell` exists so Playwright can render the shell without a session. It 404s unless `E2E_SHELL_PREVIEW=1` and the process is not production. Don't link to it.

## Slice workflow

One vertical slice per PR. The PR description states:

1. Acceptance criteria a reviewer can check.
2. An explicit out-of-scope list.

Do not start the next slice's tables, screens, or API calls "while you're here." S0's out of scope is cards, dictionary, AI calls, FSRS, TTS, furigana, the interview module, offline review, and creating the cloud projects.

Planned slices, for context only:

- S1 Card table + dedupe
- S1.5 Cloud TTS clips in R2 (`audio_clip`). `usage_event` already exists from S2; this slice only widens its checks.
- S2 AI analyze (`/analyze`), suggested cards, `source`, `usage_event`
- S3 FSRS daily review, including offline review
- S4+ registers, reading, TTS, shadowing, N1 sprint, 就活
