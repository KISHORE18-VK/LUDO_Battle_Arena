---
name: release-process
description: Workflow for releasing: tests, security, audit, changelog, tag.
---

# Workflow: release-process

Steps:
1. `/test` — all tests pass.
2. `/security-check` — all pass.
3. `/audit` — no critical gaps.
4. Update `CHANGELOG.md` and version.
5. Tag the release.
6. Record in `.claude/memory/CHANGELOG.md`.
7. `/checkpoint`.

Constraint: No release with failing tests or unresolved security findings.
