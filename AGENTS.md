<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 拾い語 agent guide

拾い語 (code name `hiroigo`) is a personal Japanese-learning and interview-practice PWA. The owner reviews and merges every pull request. Write code, comments, and technical docs in English. UI copy and product docs under `docs/product/` are Traditional Chinese (zh-Hant). In product copy and product docs, say 就活, never 求職.

## Product docs and shared skills

- Product spec (source of truth): `docs/product/spec.md`
- Slice index and slice docs: `docs/product/slices/`
- Shared skills: `.agents/skills/` is the canonical copy. `.claude/skills/<name>` is a symlink to `.agents/skills/<name>` so both skill loaders can use the same files.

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

One vertical slice per PR. Before implementation, write or update a slice doc at `docs/product/slices/<id>.md` with: goal, scope, out of scope, acceptance criteria, data and migration notes, test plan, and a wireframe link when the slice has new UI. See the `write-slice` skill.

Any slice with new UI needs a low-fi clickable wireframe, using fake data, at mobile (390px) and desktop widths. The owner must approve the wireframe before implementation starts.

The PR description states:

1. Acceptance criteria a reviewer can check.
2. An explicit out-of-scope list.

Do not start the next slice's tables, screens, or API calls "while you're here."

The owner reviews and merges every pull request. Do not merge.

Keep the `## Parker 待辦` section in `README.md` current: add items that need the owner, and tick or remove ones that are done, in the same PR as the change that causes them.

A push to `main` deploys automatically after CI passes: apply Supabase migrations with `supabase db push` (already-applied versions are skipped), then `wrangler deploy`.

## Product rules

- App time zone is Asia/Tokyo. `APP_TIME_ZONE` in `src/lib/time.ts` is the only time-zone declaration. `formatAppDateTime` shows Tokyo time with no "JST" label.
- Use only AI APIs that do not train on user data. Do not use free tiers that use content to improve the product.
- The monthly budget for AI plus TTS is US$100. Never invent prices or facts; when stating a price, cite a verification date and a source link.

## Slices

For status, PR links, and slice docs, see `docs/product/slices/README.md`. Implementation follows the `implement-slice` skill.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
