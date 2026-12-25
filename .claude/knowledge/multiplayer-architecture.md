# Multiplayer Architecture

> The backend match service and WebSocket path are implemented; the online
> frontend and production hardening remain. Canonical rules and decision status
> live in `docs/architecture/LUDO_GAME_RULES.md` and
> `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.

## Goals

- Server-authoritative state for local and online play using one shared pure
  Python engine.
- 2–6 active teams (houses), 1–2 players per team, maximum 12 players, four
  shared team tokens per active team (max 24); solo and duo teams may coexist.
- Permanent six-house board with inactive houses disabled while the main track
  stays continuous.
- Interleaved two-round scheduling, bonus rolls staying with the same scheduled
  player/opportunity, optional match-level Friendly Fire (default off).
- Safe reconnection (60-second window), duplicate-action protection and
  optimistic concurrency at the application layer.
- No Redis/Kafka/Kubernetes/distributed infrastructure required at this stage;
  room/action serialization on a single server process, with MongoDB as
  authoritative store.

## Components

### Match / Room
Groups active teams for one match. Lifecycle: created → waiting → ready →
in-progress → finished (final-termination semantics pending P-18). Persisted
match document holds config, teams/players/houses, placements and status;
domain events are stored in a separate MongoDB collection (16 MB document
limit). Indexes are required for match ID, invite code, player membership,
match status and matchmaking.

### Player Session
One active WebSocket session per authenticated player; session ties player ID
to match/team/house. Reconnection reuses player identity and restores
authoritative snapshot/state and event sequence.

### WebSocket envelope (planned)
`{ type, payload, clientMsgId, timestamp }`. Client intents are validated
server-side; clients never supply trusted dice, ownership, winner, match status
or legal moves.

## Server-authoritative flow

1. Client sends an action with unique `clientMsgId` and expected state version.
2. Server validates session, team/house membership, scheduled player,
   opportunity/pending state, version and duplicate `clientMsgId`.
3. Server applies the action through the validated orchestration boundary of
   the pure engine (dice generated server-side).
4. On success, server persists state + events atomically/idempotently and
   broadcasts authoritative state/events; duplicate actions re-ack without
   re-applying. Invalid/stale/forged actions are rejected with state unchanged.
5. Client renders authoritative state; animation never determines outcomes.

## Scheduling and reconnect semantics (approved baseline)

- Interleaved by round among active teams; duo teammates each get one
  opportunity, solo players one per round; completed teams removed.
- Bonus rolls remain with the current scheduled player and do not create or
  consume scheduled opportunities.
- No legal move ends the current opportunity; skip consumes current only.
- On disconnect, a 60-second reconnect window applies. After expiry the
  disconnected player's current opportunity is auto-skipped while preserving
  authoritative state; duplicate dice/actions/opportunities are never created.
- Reconnect restores match/player/team identity, round, scheduled player,
  tokens, dice, bonus, config, placements and event sequence; stale client
  state is rejected.
- Pending: reconnect-after-skip behavior (P-15), skip authorization/timing,
  resolution ordering/state fields (P-16), duo player ordering (P-10), final
  termination/tie-breaks (P-18).

## Concurrency / idempotency

- Serialize actions per match, with optimistic concurrency (state version) and
  idempotency keys (`clientMsgId`) enforced at the application/service layer.
- Persist authoritative state before acknowledging; no timer, network,
  WebSocket or database code inside the pure engine.

## Dice source and match-version compatibility

- New online matches use `ProductionDiceSource` backed by
  `secrets.randbelow(6) + 1`, which gives unbiased d6 results without modulo
  reduction. The `MatchService` supplies this source explicitly.
- Persisted `dice_rng_version=2` means stateless secure production rolls; no
  dice generator state advances or is stored. `dice_rng_version=1` preserves
  the historical SplitMix64 sequence. Missing versions in older match state
  deserialize as version 1 so recovery continues with the original next roll.
- `EngineDice` remains available for deterministic seeded simulations and
  `ScriptedDice` for exact tests. They are not selected by production
  configuration; test injection is explicit.
- The REST and WebSocket action schemas reject extra dice fields. Clients
  request a roll only; the authoritative service records the result in state,
  the action response, and the ordered `DiceRolled` event stream. Public state
  excludes RNG state and seed data.

## Remaining work

Online frontend gameplay, production hardening and end-to-end verification.
