---
name: release
description: Prepare a release: run tests, security check, update docs/memory, tag version.
---

# Command: /release

Purpose: Cut a release following quality gates.

Steps:
1. Run `/test` — all tests must pass.
2. Run `/security-check` — all checklist items pass.
3. Run `/audit` — no critical gaps.
4. Update `CHANGELOG.md` and version.
5. Update docs if changed.
6. Tag the release and record in `.claude/memory/CHANGELOG.md`.

Constraint: No release with failing tests or unresolved security findings.
