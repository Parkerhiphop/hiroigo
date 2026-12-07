---
name: write-slice
description: Draft or revise a product slice and its acceptance criteria before implementation.
---

Follow [AGENTS.md](../../../AGENTS.md) and read the [product spec](../../../docs/product/spec.md). Verify prices and facts, and keep scope to what the owner has agreed to.

Write `docs/product/slices/<id>.md` using the slice ID and add or update its [index row](../../../docs/product/slices/README.md). Include all seven sections.

1. **Goal** — summarize the outcome in one short paragraph.
2. **Scope** — describe what ships.
3. **Out of scope** — list the work this slice excludes.
4. **Acceptance criteria** — describe observable checks the owner can run in the app or CI.
5. **Data and migration notes** — list changes to tables, columns, RLS, grants, unique keys, and storage paths, or state that there are none.
6. **Test plan** — identify unit, pgTAP, and Playwright coverage to add or update.
7. **Wireframe** — for new or changed UI, link the wireframes and diagrams for every UI state in the repo docs. Follow AGENTS.md for format and approval before coding. Otherwise, write “no new UI.”

Share the slice doc and acceptance criteria with the owner for review. Do not open an implementation PR or merge anything from this skill.
