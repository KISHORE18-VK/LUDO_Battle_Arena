# Rule 12 — Security

## Secrets
Never commit secrets. Use environment variables and `.env` (gitignored).
Real secrets come from a secret manager in production.

## Authentication
JWT access tokens (HS256), short expiry. Passwords hashed with bcrypt.

## Authorization
Every mutable endpoint requires authentication and ownership checks.

## Input validation
Validate all input at the API boundary; sanitize before storage/display.

## Logging
Never log tokens, passwords or PII.

## Security review
Use `.claude/quality/security-checklist.md` before any release.
