# Reliability Checklist

- [ ] Backend starts successfully (`uvicorn app.main:app`).
- [ ] Health endpoint returns 200.
- [ ] Game engine is deterministic with seeded dice.
- [ ] State is immutable; pure transitions.
- [ ] Multiplayer actions serialized per room (when implemented).
- [ ] Reconnection preserves session state (when implemented).
- [ ] Tests pass reliably (no flaky tests).
