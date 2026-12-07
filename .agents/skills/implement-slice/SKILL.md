---
name: implement-slice
description: Build and open a PR for an approved product slice.
---

Read [AGENTS.md](../../../AGENTS.md), the [product spec](../../../docs/product/spec.md), and the slice doc before starting.

- Require an approved slice doc with acceptance criteria and an explicit out-of-scope list. For new or changed UI, confirm that the owner has approved the wireframes and diagrams for every UI state before coding.
- Start a branch from `main` and implement only the approved slice. Open one PR for the slice.
- For open questions, use the documented recommended default in the slice doc or spec. Ask the owner only if neither gives a default.
- Follow the tests-first and pre-PR checks in AGENTS.md.
- Link the slice doc in the PR description and restate its acceptance criteria and out-of-scope list.
- Attach screenshots for UI changes, showing mobile and desktop when the layouts differ.
