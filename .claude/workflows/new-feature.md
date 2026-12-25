---
name: new-feature
description: End-to-end workflow for adding a new feature: plan, implement, test, review, document, checkpoint.
---

# Workflow: new-feature

Steps:
1. `/plan` — define scope, acceptance criteria, tasks in `TASKS.md`.
2. Load relevant agent + skill (progressive disclosure).
3. `/implement` — write code + tests.
4. `/test` — run backend + frontend tests; all must pass.
5. `/review` — code-reviewer approves.
6. Update docs (`docs/`, `.claude/knowledge/`) and `.claude/memory/PROGRESS.md`.
7. `/checkpoint` — save progress and decisions.

Exit criteria: Tests pass, review approved, docs/memory updated.
