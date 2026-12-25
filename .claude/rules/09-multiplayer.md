# Rule 09 — Multiplayer

## Server-authoritative
The server is the single source of truth. Clients never predict state.

## Concepts (documented, not implemented)
- Game rooms (created/waiting/ready/in-progress/finished/closed).
- Player sessions (one WebSocket per authenticated player).
- WebSocket message envelope with `clientMsgId` for duplicate protection.
- Turn validation: only current player acts, steps == dice value.
- Reconnection: resume session + latest state sync.
- Duplicate action protection: dedupe by `clientMsgId`.
- Concurrent actions: serialized per-room queue.
- State synchronization: broadcast full GameState after each change.

## Implementation phase
Phase 4. Not implemented at bootstrap.

## No distributed infra
Single in-memory server at this stage; no Redis/Kafka.
