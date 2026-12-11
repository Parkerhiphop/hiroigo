---
name: implement-slice
description: Build and commit an approved product slice locally, delegating the code to Codex.
---

Read [AGENTS.md](../../../AGENTS.md), the [product spec](../../../docs/product/spec.md), and the slice doc before starting.

- Require an approved slice doc with acceptance criteria and an explicit out-of-scope list. For new or changed UI, confirm that the owner has approved the wireframes and diagrams for every UI state before coding.
- Work on `main` locally. Do not open a PR. Implement only the approved slice.
- Delegate the implementation to Codex with the `codex` skill. The brief restates the slice's acceptance criteria, out-of-scope list, and tests to write first.
- Review Codex's diff against the acceptance criteria and run the checks yourself before committing.
- For open questions, use the documented recommended default in the slice doc or spec. Ask the owner only if neither gives a default.
- Follow the tests-first and pre-commit checks in AGENTS.md.
- Reference the slice doc in the commit message, and record the commit in the slice index.
- Show the owner screenshots for UI changes, mobile and desktop when the layouts differ.
- Push only when the owner asks.
