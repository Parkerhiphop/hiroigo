<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 拾い語 agent guide

## Product and workflow

- [Product spec](docs/product/spec.md) is the source of truth. Slice docs, status, and commit links live in [the slice index](docs/product/slices/README.md).
- Use [write-slice](.agents/skills/write-slice/SKILL.md) before [implement-slice](.agents/skills/implement-slice/SKILL.md). The canonical skills live in `.agents/skills/`; `.claude/skills/` entries are symlinks.
- For new or changed UI, include low-fi clickable wireframes with fake data at 390px and desktop widths and diagrams of every UI state in the repo docs. Parker must approve them before coding starts.
- For unresolved slice questions, use the recommended default documented in the spec or slice doc. Ask Parker only when neither documents a default.
- Since 2026/12/12, do not open PRs. Develop locally and commit directly on `main`. Push only when Parker asks, because pushes to `main` deploy.
- Delegate implementation to Codex with the `codex` skill: Claude writes the brief and reviews the diff and test results; Codex writes the code.
- One vertical slice per commit or short commit series. Keep the next slice’s tables, screens, and API calls out of scope.
- Do not keep an owner to-do list in the repo. When Parker must do something by hand (a key, a production import, a review), tell Parker in chat with the exact steps.
- Write code, comments, and technical docs in English. Write UI copy and `docs/product/` in Traditional Chinese (zh-Hant), using 就活 and never 求職.
- Use Asia/Tokyo only via `APP_TIME_ZONE` in `src/lib/time.ts`. Use `formatAppDateTime` for display without a JST label.
- Use only AI APIs that do not train on user data. Exclude free tiers that use content to improve the product. AI and TTS share a US$100 monthly budget. Verify facts and cite a source and verification date for prices.

## Stack and local development

- Use Next.js 16 App Router, strict TypeScript, Tailwind, and shadcn/ui. Reuse primitives in `src/components/ui/` and put feature components in `src/components/`.
- Supabase is the sole backend. Use Route Handlers, Server Actions, and `src/proxy.ts` for server code. Vinext runs the proxy on Workers. Keep it named `proxy.ts`.
- See [README.md](README.md) for pnpm commands. Develop against local Supabase (`pnpm db:start`) with fake AI/TTS providers. Do not touch production Supabase during development.
- Create the Supabase server client per request. Keep provider secrets out of files and logs. Read them only on the server and never expose them through `NEXT_PUBLIC_` or send them to the client.
- Keep the signed-in shell in `src/app/(app)` and `/sign-in` and `/auth/callback` outside it. Keep `/e2e/shell` unlinked and available only outside production with `E2E_SHELL_PREVIEW=1`.
- Use `public/sw.js` for service-worker behavior. Keep offline review caching in its fetch listener as specified for S3.
- Use the [Vinext and Wrangler deployment path](docs/cloudflare.md). Pushes to `main` deploy after CI passes, applying Supabase migrations before Wrangler deploys.

## Data and auth

- Make one change per migration in `supabase/migrations/`. Never edit an already-applied migration.
- Give each user-owned table `user_id uuid not null references auth.users(id) on delete cascade`, RLS enabled in the same migration, and explicit grants. Restrict policies to `authenticated` with `user_id = (select auth.uid())`. For `public.profiles`, use the auth user’s ID as the primary key and `id = (select auth.uid())` in its policy.
- Prefix storage keys with `{user_id}/`.
- Read [docs/auth.md](docs/auth.md) before changing sign-in. Use `getClaims()` for server identity checks and Supabase Auth for passkeys. Changing `rp_id` invalidates enrolled passkeys.

## Tests

- Add or update a failing test before implementing behavior changes. Use Vitest for pure rules, Playwright for user-visible flows and redirects, and pgTAP for RLS, triggers, and unique constraints.
- Before committing, pass `pnpm check`, any tests listed in the slice doc, and `pnpm test:e2e` and `pnpm test:db` when the change requires them.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
