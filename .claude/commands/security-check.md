---
name: security-check
description: Run a security review: secrets, auth, authorization, input validation, logging.
---

# Command: /security-check

Purpose: Verify security by design before a release.

Steps:
1. Read `.claude/rules/12-security.md` and `.claude/quality/security-checklist.md`.
2. Confirm no secrets in code or git history.
3. Confirm JWT + bcrypt for auth, authorization on mutable endpoints.
4. Confirm input validation and no logging of tokens/PII.
5. Report pass/fail per checklist item.

Constraint: Never claim security verified without an actual review.
