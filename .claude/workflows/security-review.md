---
name: security-review
description: Workflow for security review: secrets, auth, authorization, validation, logging, checklist.
---

# Workflow: security-review

Steps:
1. `/security-check` — run checklist.
2. Confirm no secrets in code/git history.
3. Confirm JWT + bcrypt auth, authorization on mutable endpoints.
4. Confirm input validation, no logging of tokens/PII, no stack traces to clients.
5. Document findings in `.claude/memory/KNOWN_ISSUES.md` if any.
6. Fix findings, re-review.
7. `/checkpoint`.

Exit criteria: All checklist items pass or accepted risks documented.
