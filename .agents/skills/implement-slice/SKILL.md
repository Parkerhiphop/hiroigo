---
name: implement-slice
description: Implement an approved slice doc from docs/product/slices/. Create a branch, add migrations with RLS and grants, write tests first, and put screenshots in the PR. Use when coding a slice that already has a slice doc, and an approved wireframe if it has new UI. Do not use to invent scope or to skip the slice doc.
---

# Implement a slice

Read the slice doc in `docs/product/slices/`, `AGENTS.md`, and `docs/product/spec.md` first. Implement only what the slice doc lists. If a required decision is missing, stop and ask; do not invent product behavior, prices, or facts.

## Preconditions

- A slice doc exists with acceptance criteria and an explicit out-of-scope list.
- If the slice has new UI, the owner has already approved the wireframe linked in that doc. If they have not, stop and do not start the UI.

## Branch and PR

- Work on a new branch from `main`. One vertical slice per PR.
- The owner reviews and merges every pull request. Do not merge.
- The PR description must restate the acceptance criteria and the out-of-scope list, and should link the slice doc.
- A push to `main` deploys automatically after CI (migrate, then `wrangler deploy`). Do not add a deploy path of your own.

## Implementation

- Follow the stack, folder, auth, and data rules in `AGENTS.md`.
- Tests first: add or update the failing test, then implement. Unit-test pure rules; use Playwright for what a person sees; use pgTAP for RLS, triggers, and unique constraints.
- New user-owned tables need `user_id uuid not null references auth.users(id) on delete cascade`, RLS enabled in the same migration, policies `user_id = (select auth.uid())` for `authenticated` only, and explicit grants. Never edit a migration that has already been applied.
- Storage keys start with `{user_id}/`. Provider secrets stay server-only: never `NEXT_PUBLIC_` them, never send them to the client, never log them.
- App time zone is Asia/Tokyo via `APP_TIME_ZONE` in `src/lib/time.ts`. Use `formatAppDateTime` and do not print a "JST" label.
- UI copy is Traditional Chinese (zh-Hant). Say 就活, never 求職. Code, comments, and technical docs stay in English.
- Do not start the next slice's tables, screens, or API calls.

## Before handing back

- `pnpm check` and the tests listed in the slice doc (including `pnpm test:e2e` and `pnpm test:db` when they apply) must be green.
- Attach screenshots in the PR for any UI change (mobile and desktop when the layout differs).
- Do not leave a failing lint, typecheck, or test for the owner to notice.
