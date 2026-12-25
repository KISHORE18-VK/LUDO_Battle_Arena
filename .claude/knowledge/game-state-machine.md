# Game State Machine

> Current engine modules remain the legacy generic 2–4-player free-for-all
> foundation with defects D-01..D-14. The approved six-house/team-based state
> machine below is documented for implementation after the pending Phase 2
> approvals are recorded in `docs/architecture/LUDO_GAME_RULES.md`.

## Approved token lifecycle

`BASE` → `MAIN_TRACK` → `HOME_LANE` → `FINISHED` (explicit domain models,
validated transitions, ownership/team invariants, copy-on-write transitions).

- Base exit on die 1 or 6 consumes the roll and lands on the team's own start
  cell. On a six with an eligible base token, the player chooses release vs
  moving an existing token; the six bonus roll stays with the same scheduled
  player. Roll-1 choice when both are eligible is pending P-04.
- Clockwise forward-only movement on the permanent six-house track; private
  per-house home lanes; safe cells protected from every capture including
  Friendly Fire; same-team stacking; no blockades; exact finish required;
  overshoot illegal. Token ownership is team-level and unchanged by capture.
- Capture returns eligible tokens to their own team base atomically. Multi-token
  capture counts as one capture event. Friendly Fire is optional match-level,
  disabled by default, allows teammate capture only when enabled, never
  self-capture, and safe cells stay protected.
- A team completes when all four shared tokens are `FINISHED`; first completed
  team earns 1st place, the match continues for remaining placements and the
  completed team is removed from future scheduling.

## Scheduling / opportunity lifecycle

- Interleaved two-round scheduling among active teams: Round 1 first
  participant of each active team, Round 2 second participant. Duo teammates
  each get one opportunity per round; a solo player represents the team in both
  rounds. Inactive houses are never scheduled; completed teams are removed.
- Bonus rolls (single extra roll per resolved action, priority Six → Capture →
  Finish, all qualifying sources recorded) stay with the current scheduled
  player inside the current opportunity and never create/consume an extra
  opportunity.
- No legal move automatically ends the current opportunity. Explicit skip
  consumes only the current opportunity. After a 60-second online reconnect
  timeout the disconnected player's current opportunity is auto-skipped,
  preserving authoritative state; duplicate dice/actions/opportunities are
  never created.

## Pending state-model decisions (NOT APPROVED)

- P-16: exact turn resolution ordering and pending-state model (separate
  server-authoritative `AWAITING_ROLL` / `AWAITING_MOVE` states recommended),
  fields reset at opportunity boundaries, event order.
- P-11: exact third consecutive six treatment and streak reset.
- P-15: skip authorization/timing and reconnect-after-skip behavior.
- P-18: final termination/timeout/abandoned-team placement calculation and
  tie-break/admin termination.

## Current legacy behavior (for reference only)

The existing engine still exposes `roll_dice(state, player_id)` and
`next_turn(state)` over a generic 2–4-player free-for-all model with known
defects (capture not returning tokens, win detection unreachable, overshoot
wrap, etc.). Do not treat it as the product state machine. Details:
`PHASE_3A_DISCOVERY_REPORT.md`; plan: `docs/architecture/PHASE_3_IMPLEMENTATION_PLAN.md`.
