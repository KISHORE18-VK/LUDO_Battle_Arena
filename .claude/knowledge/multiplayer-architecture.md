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

## Voice chat signalling (added 2026-12-30)

- Optional peer-to-peer WebRTC audio mesh among participants of one match
  (lobby or in-progress). No server media relay, recording or persistence; no
  gameplay state/event writes.
- Transport: existing authenticated match WebSocket, client message
  `type="voice_signal"` with strict payload (`signal` in `offer|answer|ice|
  hello|bye|mute`, optional `to`, `sdp`, `candidate`, `muted`; extra fields
  rejected with `INVALID_VOICE_PAYLOAD`). Server relays `{match_id, from,
  signal, ...}` to the targeted in-match socket, or all other in-match sockets
  for broadcast signals (`hello`, `mute`, broadcast `bye`). Missing target in
  the same match -> `VOICE_TARGET_OFFLINE`. Self-targeting is rejected.
- Hub tracks voice-active sockets via `hello` / broadcast `bye`; disconnect
  only emits a `voice_signal` `bye` when the socket announced voice, so existing
  presence-only disconnect tests/behavior remain unchanged.
- Frontend: `MatchSocket.sendVoiceSignal` / `onVoiceSignal`; `useMatchChannel`
  adds `sendVoiceSignal` / `subscribeVoiceSignals` and filters
  `INVALID_VOICE_PAYLOAD` / `VOICE_TARGET_OFFLINE` from gameplay errors;
  `useVoiceChat` (mic permission, deterministic offerer by smaller player id,
  ICE buffering, remote streams, mute, stop/cleanup, reconnect re-hello);
  `VoiceChatControl` rendered via `headerExtra` in `GameScreen` and `LobbyView`
  from `OnlineMatchRoom`. Remote audio plays in hidden `<audio>` sinks.
- Defaults to public Google STUN; override with `VITE_VOICE_ICE_SERVERS`
  (JSON `RTCIceServer[]`). No TURN bundled; HTTPS/localhost required for mic.
- Tests: `backend/tests/unit/test_realtime_ws.py` voice relay/validation/
  disconnect tests; `frontend/src/tests/voiceChat.test.tsx` and
  `realtime.test.ts` voice coverage.

## AI bot seats and paced turns (added 2026-12-30, paced 2026-12-31)

- Online bot seats live in `teams[].seats[].is_bot` / `bot_player_ids`
  (`bot_<12hex>`), added only in `LOBBY` via create-room seat specs or host
  `POST /{match_id}/bots`; bots are excluded from presence/offline/elimination
  and active-player lists and always appear online.
- Server heuristic `six_house/ai.py` and local mirror `frontend/src/game/localAi.ts`
  choose deterministically among engine-generated legal moves only.
- `MatchService._run_bot_turns` / `_advance_bots_once` commit one bot action
  per state version in a background asyncio task guarded by a per-match lock
  plus deterministic `auto-bot:{match_id}:{version}:{kind}` action ids. Each
  action goes through the normal `_action`/`_notify` pipeline, so realtime
  broadcasts arrive as incremental single-version `state_sync` updates
  (dice roll then coin movement) rather than a batched version jump.
- Pacing delay is read from `bot_roll_delay_seconds` / `bot_move_delay_seconds`
  (env `BOT_ROLL_DELAY_SECONDS=1.6`, `BOT_MOVE_DELAY_SECONDS=2.8`), matching the
  local `LocalGame.tsx` bot timer. Sweeper/job reconciliation only schedules
  the runner; it never resolves a whole bot turn synchronously. Tests inject
  zero delays and await `service.wait_for_bots(match_id)` for deterministic
  outcomes; `test_online_bot_turn_commits_one_animated_step_per_update` asserts
  per-version single-step roll/move broadcasts.
