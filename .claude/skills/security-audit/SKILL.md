---
name: security-audit
description: Perform security review: secrets, auth, authorization, input validation, logging, error handling.
---

# Skill: Security Audit

Purpose: Verify security by design before releases.

When to use: Before any release, after auth/security changes, or on request.

Steps:
1. Read rule 12 (security) and `.claude/quality/security-checklist.md`.
2. Confirm no secrets in code or git history.
3. Confirm JWT + password hashing (bcrypt) used for auth.
4. Confirm authorization on mutable endpoints.
5. Confirm input validation and no logging of tokens/PII.
6. Confirm no stack traces exposed to clients.

Constraint: Never claim security verified without an actual review.
