# Multiplayer Architecture

> **Status: implementation reference.** The backend match service, persistence,
> REST actions and WebSocket action path are implemented. The online game UI and
> production deployment hardening remain separate work. Approved game rules
> live in `docs/architecture/LUDO_GAME_RULES.md`; decision status lives in
> `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md`.

## Goals

- Server-authoritative state for local and online play through one shared pure
  Python engine.
- 2–6 active teams (houses), 1–2 players per team, max 12 players, four shared
  team tokens per active team (max 24); solo and duo teams may coexist.
- Permanent six-house board; inactive houses have no players/tokens/turns/
  victory/capture/blockers, and main-track cells remain continuous and
  traversable.
- Interleaved two-round team scheduling, single extra-roll bonus policy,
  optional match-level Friendly Fire (disabled by default), multi-placement
  matches, 60-second reconnect handling, duplicate-action protection and
  optimistic concurrency at the application layer.
- No Redis/Kafka/Kubernetes/microservices at this stage; serialize match
  actions in a single server process, with MongoDB as authoritative persistence.

## Components

### Match / Room
Lifecycle: created → waiting → ready → in-progress → finished. Fields include
match ID, invite code, config (active houses/teams, Friendly Fire flag),
teams/players, authoritative game state, placements, status, version and
timestamps. Final termination/timeout/tie-break semantics remain pending P-18.
Match persistence stores matches/config/teams/players/state/placements; domain
events go in a separate collection (MongoDB 16 MB document limit). Required
indexes cover match ID, invite code, player membership, status and matchmaking.

### Player Session
One active WebSocket session per authenticated player, bound to match/team/
house membership. Reconnection reuses player identity and restores the
authoritative snapshot/state and event sequence.

### WebSocket Envelope
`{ type, payload, clientMsgId, timestamp }`. Server messages include state sync,
domain events, errors and acknowledgements. Clients never supply trusted dice,
ownership, winner, match status or legal moves.

## Server-authoritative action flow

1. Client sends an action (`roll_dice`, `move_token`, `skip_turn`, or approved
   lifecycle/reconnect operation) with a unique `clientMsgId` and expected state
   version.
2. Server validates session, team/house membership, scheduled player,
   opportunity/pending state, version and duplicate `clientMsgId`.
3. Server applies the action via the validated engine orchestration boundary;
   dice are generated server-side.
4. On success, server persists state and events atomically/idempotently, then
   broadcasts authoritative state/events. Duplicate actions are re-acknowledged
   without re-application; invalid/stale/forged actions are rejected unchanged.
5. Clients render authoritative state; animation never determines outcomes.

## Scheduling, bonus and reconnect behavior

- Active teams only; interleaved by round; duo teammates each get one
  opportunity per round; a solo player represents the team in both rounds;
  completed teams are removed from future scheduling.
- Bonus extra rolls remain with the same scheduled player inside the current
  opportunity and never create or consume scheduled opportunities.
- No legal move automatically ends the current opportunity; explicit skip
  consumes only the current opportunity.
- Online reconnect window is 60 seconds. After expiry the disconnected player's
  current opportunity is auto-skipped while authoritative state is preserved;
  duplicate dice/actions/opportunities are never created and stale client state
  is never accepted.
- Pending product decisions: skip authorization/timing and reconnect-after-skip
  (P-15), exact resolution ordering/pending-state reset (P-16), duo teammate
  ordering (P-10), final termination/placement/tie-break/admin rules (P-18).

## Concurrency and persistence boundary

- Serialize actions per match; enforce optimistic concurrency with a state
  version and idempotency with `clientMsgId` at the application/service layer.
- Persist authoritative state before acknowledgement.
- No timers, network, WebSocket, FastAPI or MongoDB imports inside the pure
  engine.

## Dice source and persisted-match compatibility

- New online matches use the backend `ProductionDiceSource`, which draws each
  face with Python `secrets.randbelow(6) + 1`; `randbelow` avoids modulo bias.
  The request contains no result, and the server persists the resulting
  `DiceRolled` event and authoritative state.
- Dice behavior is versioned in persisted match configuration. Version 2 is
  stateless secure randomness and persists no dice-generator position; version
  1 remains the historical SplitMix64 stream for existing matches. A missing
  version on a pre-upgrade document is interpreted as version 1, preserving
  its next roll through restart/recovery.
- `EngineDice` remains available for reproducible simulations and
  `ScriptedDice` for exact test cases. Both are injected explicitly; neither is
  the default source for online matches.
- RNG state and setup seed are omitted from participant/public state. Events
  retain each accepted die result for event replay. Repeated action IDs replay
  the original committed response rather than drawing again.

## Remaining implementation work

The frontend online game experience, production deployment hardening and
end-to-end verification remain. The backend domain engine, room/session
management, WebSocket routes, matchmaking, match/event persistence and
reconnect handling are present in the repository.

## Voice chat (WebRTC signalling over the match socket)

Online match participants can optionally join live voice chat from the lobby or
battle header. Microphone permission is requested only when the player
explicitly clicks **Voice**; denying or missing permission shows an inline
explanation and never affects gameplay.

- **Media path:** peer-to-peer WebRTC audio mesh (each participant connects to
  every other participant in voice). Audio never passes through or is recorded
  by the application server, and nothing is persisted.
- **Signalling:** the existing authenticated match WebSocket relays small
  `voice_signal` client messages (`signal` in `offer | answer | ice | hello |
  bye | mute`) scoped strictly to the sender's match. Payloads are validated
  server-side (`INVALID_VOICE_PAYLOAD`); targeting a player without an open
  socket in the same match returns `VOICE_TARGET_OFFLINE`. Both error codes are
  surfaced only to voice callers and are isolated from gameplay error banners
  and action idempotency. Voice signalling never mutates match state or events.
- **Negotiation:** peers announce availability with `hello`; the participant
  with the lexicographically smaller player id creates the offer for a pair,
  the other answers. ICE candidates are relayed as a strict subset
  (`candidate`, optional `sdpMid`, `sdpMLineIndex`, `usernameFragment`, max
  4096 chars) and buffered until the remote description is set. `mute`
  broadcasts microphone mute state; `bye` tears down a peer or the whole voice
  session. On disconnect the hub broadcasts `bye` only if that socket had
  announced an active voice session (`hello`), preserving presence-only wire
  behavior for non-voice sockets.
- **Client lifecycle:** `useVoiceChat` owns `getUserMedia` (echo cancellation,
  noise suppression, auto-gain), peer connections, remote audio streams, mute
  and cleanup. Leaving voice, cancellation, match switch or unmount stops all
  local tracks, closes every peer connection and broadcasts `bye`.
- **ICE configuration:** defaults to public Google STUN servers. Deployments
  can override via `VITE_VOICE_ICE_SERVERS` (JSON array of `RTCIceServer`).
  No TURN relay is bundled: participants behind restrictive/symmetric NATs may
  fail to establish audio, and device capture requires a secure context
  (HTTPS or localhost).

## AI opponents and paced bot turns

- **Seats:** AI players occupy normal team seats (`SeatSpec.is_bot`) in solo or
  duo teams for local pass-and-play and private online rooms. Online room
  creation may fill empty seats with bots, and the host can add bots in the
  lobby (`POST /api/v1/matches/{match_id}/bots`). Bots receive generated
  `bot_*` ids, are excluded from presence/offline/elimination tracking, and are
  always shown online in match views.
- **Decisions:** both the local chooser (`frontend/src/game/localAi.ts`) and
  the server chooser (`backend/app/game_engine/six_house/ai.py`) score only
  engine-generated legal moves (finish, capture, leave base, lane entry,
  progress, safety, friendly-fire/threat penalties) and never invent rules.
- **Online pacing:** `MatchService` runs a per-match background AI runner that
  commits **one** bot action at a time, broadcasting each action as its own
  `state_sync` with a single-version increment. Delays mirror local
  pass-and-play (`BOT_ROLL_DELAY_SECONDS=1.6` before a bot roll/decision,
  `BOT_MOVE_DELAY_SECONDS=2.8` before a bot move), so clients animate the dice
  roll and step-by-step coin movement instead of receiving a batched version
  jump. Deterministic `auto-bot:{match_id}:{version}:{kind}` action ids keep
  retries, concurrent sweeps and multi-worker reconciliation idempotent.
