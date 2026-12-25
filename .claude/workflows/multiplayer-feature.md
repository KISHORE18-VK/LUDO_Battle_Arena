---
name: multiplayer-feature
description: Workflow for multiplayer features: rooms, sessions, WebSockets, authoritative state, reconnection, sync.
---

# Workflow: multiplayer-feature

Steps:
1. Read rule 09 (multiplayer) and `docs/architecture/multiplayer.md`.
2. Implement game room lifecycle and player sessions.
3. Implement WebSocket message envelope with clientMsgId (duplicate protection).
4. Server-authoritative state; clients never predict.
5. Turn validation + concurrent-action serialization per room.
6. Reconnection: resume session + latest state sync.
7. `/test` and `/security-check`.
8. `/review`.
9. `/checkpoint`.

Constraint: No distributed infrastructure (Redis/Kafka) at this stage.
