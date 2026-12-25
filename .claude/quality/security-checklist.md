# Security Checklist

- [ ] No secrets in code or git history (`.env` gitignored, not committed).
- [ ] `SECRET_KEY` from environment variable only.
- [ ] JWT access tokens with short expiry.
- [ ] Passwords hashed with bcrypt (when auth implemented).
- [ ] Authentication required on mutable endpoints.
- [ ] Authorization/ownership checks on player-scoped resources.
- [ ] Input validation at API boundary (Pydantic).
- [ ] No logging of tokens, passwords, or PII.
- [ ] No stack traces or internals exposed to clients.
- [ ] Errors return consistent JSON shape.

Rule: Never claim security verified without an actual review.
