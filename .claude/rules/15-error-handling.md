# Rule 15 — Error Handling

## Backend
- FastAPI exception handlers return consistent JSON error shape.
- Domain errors raised as typed exceptions; translated to HTTP at the API
  layer.
- Never expose stack traces or internals to clients.

## Frontend
- `api.ts` throws on non-ok responses; UI catches and shows user-friendly
  messages.

## Logging
- Errors logged with context (request id, user id) but no secrets.

## Game engine
- Invalid moves return `MoveValidation` (legal:false, reason) rather than
  throwing for rule violations.
