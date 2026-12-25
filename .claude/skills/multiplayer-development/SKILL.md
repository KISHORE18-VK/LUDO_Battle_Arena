---
name: multiplayer-development
description: Implement multiplayer features: game rooms, player sessions, WebSockets, server-authoritative state, turn validation, reconnection, duplicate protection, state sync.
---

# Skill: Multiplayer Development

Purpose: Implement real-time multiplayer architecture (Phase 4).

When to use: WebSocket routes, room/session managers, turn validation, reconnection, state synchronization.

Steps:
1. Read rule 09 (multiplayer) and `docs/architecture/multiplayer.md`.
2. Design WebSocket message envelope with clientMsgId for duplicate-action protection.
3. Implement server-authoritative state; clients never predict.
4. Serialize concurrent actions per room.
5. Implement reconnection: resume session + latest state sync.
6. Coordinate with game-engineer for state shape and backend-engineer for WebSocket routes.

Constraint: No distributed infrastructure (Redis/Kafka) at this stage. Multiplayer is documented but not implemented at bootstrap.
