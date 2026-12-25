---
name: audit
description: Audit the repository against project principles, quality, security, and testing rules. Reports gaps without making changes.
---

# Command: /audit

Purpose: Audit the repository against the Claude framework rules and report gaps.

Steps:
1. Read `.claude/rules/00-core-principles.md`, `03-code-quality.md`, `12-security.md`, `13-testing.md`.
2. Verify backend starts (`uvicorn app.main:app`) and tests pass (`pytest`).
3. Verify `.claude/` framework files exist and contain meaningful content.
4. Verify no secrets committed (`.env` not in git, grep for common secret patterns).
5. Verify agent/skill frontmatter is valid.
6. Report findings: what passes, what is missing, recommended actions.

Output: A concise audit report. Do not modify files.
