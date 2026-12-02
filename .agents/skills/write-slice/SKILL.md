---
name: write-slice
description: Turn a product request into a slice doc under docs/product/slices/ with goal, scope, out of scope, acceptance criteria, data and migration notes, a test plan, and a wireframe link when the slice has new UI. Use when planning a slice or writing acceptance criteria. Do not use when implementing an already-approved slice doc.
---

# Write a slice doc

Read `docs/product/spec.md`, `docs/product/slices/README.md`, and `AGENTS.md` first. Do not invent prices, product facts, or scope that the owner has not agreed to. Product docs are Traditional Chinese (zh-Hant). Say 就活, never 求職.

## Output

Write or update `docs/product/slices/<id>.md`, where `<id>` matches the index (`s0`, `s1`, `s1.5`, `s3`, …). Also add or update the row in `docs/product/slices/README.md`.

The slice doc must include:

1. **Goal** — one short paragraph of the outcome.
2. **Scope** — what this slice ships.
3. **Out of scope** — what this slice must not start, including the next slice's tables, screens, or API calls.
4. **Acceptance criteria** — checks the owner can perform on the running app or in CI. Prefer observable behavior over implementation details. Tell the owner the acceptance criteria before implementation starts.
5. **Data and migration notes** — new or changed tables, columns, RLS, grants, unique keys, and storage paths. Follow the data rules in `AGENTS.md`. If nothing changes, say so.
6. **Test plan** — unit, pgTAP, and Playwright coverage to add or update.
7. **Wireframe** — a link, or an explicit "no new UI" note.

## New UI

If the slice adds or changes a screen, make a low-fi clickable wireframe first (fake data, mobile 390px and desktop). Do not start implementation until the owner has approved that wireframe. Put the approved link in the slice doc.

## After the doc

Leave the slice doc and acceptance criteria for review. Do not open an implementation PR from this skill, and do not merge anything.
