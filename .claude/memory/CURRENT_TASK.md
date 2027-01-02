# Current Task

## Latest task (2027-01-02): Board dark circles + wood "scar" shadow fix - IMPLEMENTED (uncommitted)
- **Dark circles / coloured patches at house slots (final approach):** the 3D
  biome terrain maps no longer cut transparent holes around the four coin
  anchors; `cutCoinHoles()` / `BIOME_COIN_HOLE_RADIUS_PX` were removed. The
  opaque terrain now fully covers the wedge right up to the slot anchors, so
  neither the dark wedge base (`#26221f`) nor the flat SVG slot discs show
  through as rings/patches (empty slots blend seamlessly into the diorama; 3D
  token plinths/actors and contact decals render above the terrain). The
  earlier 20px house-coloured coin wells in `BoardHouses` were removed
  (BoardHouses is back to its original SVG slot rendering for no-webgl fallback).
- **Dark "scar" blotches on the wooden rim:** all house miniature meshes in
  `HouseEnvironment3D` set `castShadow={false}` (they still `receiveShadow`),
  and the board-wide transparent `shadowMaterial` catcher in
  `CharacterCoinCanvas` was removed. It previously caught any remaining cast
  shadows (tokens/props) outside the opaque terrain, including on the wood rim.
  Token contact-shadow decals and terrain-received coin shadows remain.
- **Verification:** `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`
  clean; focused suites `houseMiniatures`, `coinVisualEnhancements`,
  `boardOrientationIntegration`, `HouseCharacterCoin` pass (38/38). Headless
  Chrome CDP captures confirmed empty house slots now blend into the opaque
  biome terrain and the wooden rim is free of shadow blobs. Presentation-only;
  geometry/coordinates/rules untouched.

## Latest task (2027-01-01): On-board dice roll + direct coin/target move input � IMPLEMENTED (uncommitted)
- **Goal:** remove sidebar click dependency for rolling and choosing coins.
- **Board center roll control:** `GameScreen` renders the `roll-button` inside
  `.board-surface` centered over the board (gold circular die button with
  bonus-roll label, disabled states preserved); sidebar roll button removed.
- **Direct board move input:** clicking a movable board coin already submits a
  single legal move; `Board` now also renders one clickable destination target
  per legal move (`.board-move-layer`, HTML buttons positioned in rotated board
  space, `data-testid="move-option"`, selected/disabled states preserved).
  Multi-route coins stay selected on the board and their target markers pick
  the route. Sidebar legal-move list removed; turn-card copy/hint updated.
- **Easier coin picking:** enlarged invisible tap area on interactive coins
  (`character-coin__tap`) while preserving the scaled `character-coin__hit`
  contract.
- **Home-lane click fix:** enlarged tap circles of adjacent/stacked coins
  overlap in tight home-lane (and extra) cells, so SVG paint order could
  deliver a click to the wrong coin or miss. `Board` now converts the pointer
  position into canonical board space and resolves the nearest coin anchor
  (`tokenHitTest.ts`, respecting viewer rotation) before calling
  `onTokenClick`; non-movable coins are not moved through overlap.
- **Browser click fix (2027-01-01):** real-browser reproduction showed the
  R3F `Canvas` wrapper divs inside `.board-coin-layer` / `.board-dice-layer`
  kept `pointer-events: auto` and swallowed clicks even though the canvases
  themselves were click-through, so clicking a base coin after rolling 1/6
  (or any board coin/home-lane coin) did nothing. Both overlay layers now
  force `pointer-events: none !important` on all descendants; verified in
  headless Chrome that a real pointer click on a base coin exits BASE to
  MAIN_TRACK. Regression test: `boardOverlayPointerEvents.test.ts`.
- **Verification:** `npx tsc --noEmit` clean; `vite build` succeeds; focused
  suites (`tokenHitTest`, `ui`, `autoMove`, `HouseCharacterCoin`,
  `boardOrientationIntegration`, `homeExtraCells`) pass except known
  pre-existing stale failures (`ui` header/standing text, 2 `characterCoins`
  lane/track baseline); new home-lane click + nearest-anchor tests pass.

## Latest follow-up (2027-01-01): roll-button hide/reveal + no-legal-move dice result (uncommitted)
- **Roll button:** `GameScreen` hides the centre `roll-button` immediately on
  click (`rollRevealHold`) and keeps it hidden through the full dice overlay
  (`ROLLING`..`FADING_OUT`, via `diceBusy`) plus a 350 ms settle delay after
  `HIDDEN`. Hidden state uses `.board-roll-button--hidden`
  (`opacity:0; visibility:hidden; pointer-events:none`), `aria-hidden` and
  `tabIndex=-1` so it never draws over the rolling die or catches clicks;
  existing `data-testid="roll-button"` disabled/enabled contracts preserved.
- **No-legal-move result:** when the latest `OpportunityEnded` is
  `NO_LEGAL_MOVE` and the next player is in `AWAITING_ROLL`, the turn card now
  shows `Rolled N. No legal move — turn passed.` with the standard
  `data-testid="dice-result"` (N recovered from the preceding `DiceRolled`
  event; `latestNoLegalMoveRoll`). During the tumble it shows
  `Rolling the dice…` instead. Result persists until the next roll starts.
- **Verification:** `npx tsc --noEmit` clean. New/updated no-legal-move
  integration assertions in `diceIntegration.test.tsx` pass (11/12; the one
  remaining failure is the known pre-existing rolling `move-option`
  expectation), plus focused `autoMove`, `tokenHitTest`,
  `boardOverlayPointerEvents`, `HouseCharacterCoin` pass. Real headless Chrome
  timeline confirmed the button is hidden from click through `HIDDEN` and the
  350 ms delay, and `Rolled 3. No legal move — turn passed.` is visible in the
  turn card during `RESULT_DISPLAYED`/`FADING_OUT`/`HIDDEN`.

## Latest follow-up (2027-01-01): sidebar removed, top toolbar, board canvas cleanup (uncommitted)
- **Sidebar gone:** `GameScreen` no longer renders `.game-sidebar`; action
  log, Houses standings and Match controls are on-demand dropdowns in the top
  `.arena-toolbar` (mutually exclusive, Escape/outside-click close). Skip is a
  visible top-bar button (`skip-button`); local `local-board-view` select and
  hot-seat note moved to `boardViewControl` / `arenaNote` props.
- **Header polish:** arena toolbar has team-colour accent stripe (from
  `currentTeam.colour_hex`), richer glass surface and typography; turn card h3
  deduplicates house name when it equals team name (`Valkyrie`, not
  `Valkyrie · Valkyrie`). Removed the `Profile` item from primary header nav
  (profile still reachable from the user chip and Online hub link). App header
  got a subtle gradient/shadow polish.
- **Board canvas cleanup:** removed the dark-blue card, border, glow and
  constellation `::before` behind the board (`.board-stage` is transparent in
  both `app.css` and `board.css`); board surface enlarged to
  `min(100%, 1220px, max(280px, 100dvh - 220px))` (780 px at 1500x1000, no
  page scroll) with small top inset so the wooden rim clears the toolbar.
- **Follow-up cleanup (2027-01-02):** removed the `board-local-note`
  hot-seat hint (`arenaNote` prop and `.local-hint` styles) and the
  `board-move-hint` "Tap any glowing coin…" line from the turn card. The board
  legend was redesigned as a compact 2x2 glass box with SVG glyphs that mirror
  the actual board artwork: white cell + grey star (Safe cell), house-red cell
  + dark triangle marker (Gateway), three coloured cells (Private lane) and a
  multicolour gradient wedge (Citadel).
- **Tests:** updated dropdown-aware assertions across ui/app/matchRoom/phase4/
  turnTimer/cinematicsOverlay/localGameOrientation; added sidebar-absence,
  dropdown default/mutual-exclusion/Escape, top-toolbar Skip, Board View
  placement, nav-Profile removal and duplicate-name assertions.
  `npx tsc --noEmit` clean; focused suite has only the known stale baseline
  failures (seeded LocalGame dice `data-value`, Board geometry fixture, header
  `Astra · Boreas` split-span). Full suite 474 passed / 38 failed (baseline
  stale geometry/60-cell/env-var families). Real headless Chrome confirmed
  layout (no scroll, sidebar absent, board 780 px, dropdowns overlay) and
  roll/coin/skip/board-view interactions.

## Previous task (2027-01-01): Premium 3D visual performance pass — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Goal:** fix user-reported regressions after the premium 3D enhancement:
  4–6 s board-open stall, ambient snow/glow/rainbow stutter or freeze, and
  general gameplay lag. Presentation-only; no geometry/coordinates/rules/
  backend/WS/auth changes, no new dependencies.
- **Startup responsiveness:**
  - `CharacterCoinLayer` already mounts its DOM wrapper immediately; the R3F
    `Canvas` is now deferred inside `CharacterCoinCanvas` via
    `scheduleIdleTask` (`utils/idleScheduling.ts`, `requestIdleCallback` with
    `setTimeout` fallback) so the SVG board and controls paint/accept input
    first.
  - PMREM `EnvironmentRig` generation is deferred to an idle task, guarded by
    cancellation/disposal; failed generation degrades cleanly.
  - `HouseEnvironment3D` builds the six procedural dioramas progressively, one
    per idle task (`constructHouse`/`disposeHouses`), instead of one
    synchronous pass over all geometry, terrain canvases and materials.
  - `characterAssetCache` queues GLB loads with concurrency 3
    (`MAX_CONCURRENT_LOADS`), cancels pending loads and rejects on dispose,
    with epoch protection; tokens appear progressively.
  - Removed the expensive `.board-cells` SVG drop-shadow filter (and extra
    house filter transition) from `board.css`.
- **Smooth ambient rendering:**
  - `HouseAmbientEffects3D`/`HouseBeacon3D` stay demand-friendly (no
    self-invalidation); `HouseEnvironment3D`'s `AmbientClock` requests frames
    at tier `ambientFps` (`low 0 / medium 24 / high 30`), skips hidden tabs and
    invalidates immediately on visibility restore.
  - Shadow maps cached: `gl.shadowMap.autoUpdate = false`; `needsUpdate` set on
    scene/actor/house/model changes, throttled during token movement, with a
    final settle refresh. Ambient frames no longer redraw the shadow map.
  - Quality tiers tuned: high requires cores ≥ 8 and memory ≥ 8 (4-core/4 GB
    devices now medium); DPR caps `0.85 / 1.0 / 1.25` with 0.75 floor; Canvas
    `dpr={[0.75, maxDpr]}`, `stencil:false`; GLB character meshes only cast
    shadows on high tier (contact-shadow decal/pedestal still anchor them);
    ambient particle density and glow gated by resolved settings.
  - `CoinScene` actor/sequence signature invalidation avoids redundant parent
    re-render frames.
- **Capture presentation sequencing (2027-01-01):** fixed the new 3D capture/
  homecoming effects being covered by the pre-existing full-screen cinematic.
  `useCinematicDirector` accepts a presentation `hold`: newly queued cinematics
  wait (remaining ordered in the same queue) while an already visible beat is
  never hidden/restarted. `GameScreen` sets the hold on capture/finish flash
  state transitions (layout effect, before paint) for `CAPTURE_CINEMATIC_HOLD_MS
  = 1600` ms (covers 1500 ms homecoming burst, 1400 ms highlight, movement) and
  while `coinMovement.isAnimating`; skipped without WebGL or reduced motion.
  Flash/hold timers are ref-managed and cleaned up on unmount.
- **Verification (actual):** `npx.cmd tsc --noEmit` clean. Focused visual
  suite 7 files 57/57 passed (`coinVisualEnhancements` 13/13,
  `tokenLayout`, `houseAmbientEffects`, `houseActivity`,
  `HouseCharacterCoin`, `houseMiniatures`, `boardOrientationIntegration`).
  Post-sequencing recheck: cinematics/quality/orientation 3 files 62/62
  (incl. new director hold test and GameScreen 3D-capture-first test). Full
  frontend 465 passed / 35 failed across the same 12 pre-existing stale
  test files (contains the 2 known `characterCoins` baseline failures). `vite
  build` succeeds (467 modules, JS 1,496.78 kB / gzip 431.34 kB; existing
  >500 kB chunk warning). Headless Chrome SwiftShader smoke of
  `cinematics-preview.html`: board, six houses, pedestals, tokens and 3D
  canvas rendered at quality `medium`; layer/quality/reduced-motion
  attributes present; canvas ~716×716 CSS px, ready ~0.6 s after document
  load. Zero runtime exceptions and zero network failures; the only console
  error was the pre-existing `favicon.ico` 404, plus expected headless
  audio-autoplay and SwiftShader `ReadPixels` performance warnings. Backend
  untouched (prior subset 159 passed / 57 pre-existing stale failures).
- **Limitations:** no real-GPU/physical-device FPS profiling. The headless
  SwiftShader software renderer measured ~11–14 fps and slow dev-server module
  load; those numbers are not representative of hardware WebGL and were used
  only to confirm rendering/startup wiring and absence of errors. Ambient
  clock rates, tier profiles, DPR caps and deferred scheduling are covered by
  unit/build verification, not live FPS traces.
- **Next:** review/commit after user confirmation; optionally profile on a
  real mid-range laptop/phone and tune `ambientFps`/shadow size if needed.

## Previous task (2027-01-01): Premium 3D tokens & visual environment — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Scope:** presentation-only enhancement of the existing R3F character coins
  and house dioramas; zero changes to board geometry/coordinates, rules, engine,
  backend, WebSocket contracts, auth, or existing movement timing (`stepMs=180`,
  `settleMs=250`, `hopHeight=0.26` untouched). No new dependencies.
- **New modules:** `quality/coinQuality.ts` + `hooks/useCoinQuality.ts`
  (low/medium/high profiles, device heuristics, URL/localStorage override,
  reduced-motion collapse, DPR cap); `utils/coinVisualEffects.ts` (pure
  `smoothDamp`, selection visual targets, movement yaw, deterministic capture/
  homecoming particle + ring + return/pulse envelopes); `CoinPedestal.tsx`
  (shared bevelled lathed plinth + metallic trim, cached per-colour PBR
  materials, disposal); `CoinBurstEffect.tsx` (short-lived additive points +
  expanding ring, triggered only on authoritative flag transitions, initial
  state baselined so reconnect/resync mounts never replay).
- **Tokens:** `CharacterCoinCanvas` layers pedestal/GLB (GLB raised to rest on
  plinth), smooth selected/eligible lift + scale + underglow, movement facing
  and optional trail, capture drop/return and finished pulse, and particle
  bursts; inactive tokens stay calm. `CoinSelectionEffect` adds additive
  circular underglow with damped fade-in/out and reduced-motion snap.
  `CharacterCoinLayer` resolves quality, caps DPR, exposes `data-quality` /
  `data-reduced-motion`, keeps GLB cache disposal.
- **Environment:** `HouseEnvironment3D` adds one shared shadowless accent
  point light that smoothly glides/colour-fades to the active house; house
  materials are quality-aware (env intensity/bump/clearcoat); `HouseBeacon3D`
  and `HouseAmbientEffects3D` no longer invalidate every frame and only run
  transitions/flashes on rendered frames; ambient particles gated by tier and
  reduced motion. `board.css` adds pointer-transparent sheen/emboss/brass
  hairline overlay, cell depth and reduced-motion guards without SVG changes.
- **Verification (actual):** `npx.cmd tsc --noEmit` clean. New
  `coinVisualEnhancements.test.ts` 13/13 pass. Focused visual tests
  (`houseMiniatures`, `houseAmbientEffects`, `houseActivity`, `tokenLayout`,
  `HouseCharacterCoin`, new suite) 41/41 pass. `characterCoins.test.tsx`
  38 passed / 2 pre-existing baseline failures (finish-lane fixture and extra
  `cell_id` field). Full frontend suite 465 passed / 35 failed across 12
  pre-existing stale test files (same failure families noted in prior tasks;
  no new visual test failures). `vite build` succeeds (466 modules, JS
  1,492.99 kB / gzip 430.23 kB; existing >500 kB chunk warning). Backend
  domain subset command: 159 passed / 57 pre-existing stale gateway-rule
  failures in `test_arena_engine_core/scheduling/serialization`; backend has
  no working-tree changes. ESLint could not run (repo has no ESLint config).
- **Visual QA:** served `cinematics-preview.html` with Vite dev server and
  captured a 1400x1100 headless Chrome (SwiftShader WebGL) screenshot; board
  plate, six houses, ambient particles, player-coloured pedestals/tokens and
  active house lighting rendered without blank canvas or console-fatal errors.
- **Limitations:** no real-GPU/mobile FPS profiling; capture/homecoming motion
  verified by pure-math tests + compile/build, not a scripted live-match
  recording; low-tier screenshot attempt was interrupted by dev-server timeout
  (tier behavior covered by unit tests). No PDF for "Night Train N207" existed
  on disk; implementation follows the listed techniques.
- **Next:** review/commit after user confirmation.

## Previous task (2026-12-31): Online AI dice/coin animation pacing — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Goal:** make online AI turns visibly roll the dice and move coins step by
  step like local pass-and-play instead of resolving the whole bot turn in one
  state-version jump (which the animation hooks suppress).
- **Backend pacing:** replaced the synchronous `_advance_bots` multi-step loop
  with a per-match background asyncio runner (`_schedule_bot_advance` /
  `_run_bot_turns` / `_advance_bots_once`) that commits exactly one bot action
  (roll, move or skip) at a time through the normal `_action` + `_notify`
  pipeline. Each action broadcasts its own `state_sync` with `version + 1`, so
  `useAuthoritativeDiceAnimation` / `useAuthoritativeCoinMovement` animate the
  bot roll and coin steps exactly like local play.
- **Timing:** settings `bot_roll_delay_seconds=1.6` and
  `bot_move_delay_seconds=2.8` (env `BOT_ROLL_DELAY_SECONDS` /
  `BOT_MOVE_DELAY_SECONDS`, documented in `.env.example`), matching
  `LocalGame.tsx`'s 1600 ms roll / 2800 ms move bot delays. Delays are
  constructor-injectable for tests. `start_match`, human `_action`, sweeper,
  job processing and decision expiry only schedule the paced runner (never
  resolve bots synchronously); deterministic `auto-bot:{match}:{version}:{kind}`
  action ids and the per-match bot lock keep sweeps/retries idempotent.
- **Response semantics:** `_action` no longer overwrites `response["match"]`
  after bot steps; the human/actor ack reflects the state immediately after
  their own action, and subsequent bot steps arrive as separate `state_sync`
  updates. Added `service.wait_for_bots(match_id)` for deterministic tests.
- **Tests:** `backend/tests/unit/test_matches_bots.py` updated for paced runner
  and adds `test_online_bot_turn_commits_one_animated_step_per_update` (asserts
  each realtime update advances version by exactly 1 and roll/move events are
  in separate updates) plus `test_bot_pacing_delays_mirror_local_pass_and_play`.
  `backend/tests/unit/test_matches_api.py` bot endpoint test waits for bots.
  Verified: `test_arena_bot_ai.py` + `test_matches_bots.py` 16 passed; API bot
  tests 7 passed; `test_matches_service.py`/lifecycle/worker/realtime only the
  pre-existing stale gateway-route failure; `tsc --noEmit` clean;
  `autoMove.test.tsx` + `localGameOrientation.test.tsx` pass. Frontend animation
  hooks needed no changes (they already animate single-version updates).
- **Docs:** `docs/architecture/multiplayer.md` and
  `.claude/knowledge/multiplayer-architecture.md` updated with AI bot seats and
  paced turn architecture.
- **Next:** commit after review. Note: preset timings assume the client is
  connected and rendering; disconnected clients resync silently to latest
  state (existing behavior).

## Previous task (2026-12-30): AI bot seats for local and online play — IMPLEMENTED (committed 53224b2)
- **Scope:** deterministic rule-based bots in local pass-and-play and private
  online rooms (solo or duo seats), host add-bot API/UI, create-room fill-AI
  option, AI badges/hints, bot exclusion from presence/offline/voice, legal
  state scoring on both local and server (`localAi.ts`, `ai.py`).
- **Tests:** `test_arena_bot_ai.py` (7), `test_matches_bots.py` (7), API bot
  endpoint test, backend and `tsc` clean.

## Previous task (2026-12-30): Auto-move when exactly one legal move exists — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Behaviour:** `GameScreen.tsx` now auto-submits the single entry in the
  authoritative `match.legal_moves` when it is the viewer's turn and the state
  is `AWAITING_MOVE`, on both local hot-seat and online play. Multiple legal
  moves always stay a player choice (e.g. a 6/1 where a base coin can exit or a
  track coin can advance, several base coins on a 6, or one token with two
  routes). When only one coin remains movable (others finished in the citadel),
  or only one base exit exists, that single move auto-moves. `2/3/4/5` with one
  movable coin auto-move as well.
- **Guards:** waits for dice/coin animation to settle (deferred one macrotask
  so a new roll's active phase propagates; timer cancelled if animation starts),
  skips while `submitting`, for spectators/eliminated/non-current viewers and
  when `canAct` is false. Deduped by
  `matchId:state.version:tokenId:route` so a submitted/rejected move is never
  auto-retried; manual retry remains available. Turn card shows "Only one legal
  move — moving automatically."
- **Tests:** new `autoMove.test.tsx` 9/9 (GameScreen auto once/no resend,
  all-in-citadel single coin, lone 1 base exit, 6 base+track choice, multi-base
  choice, submitting gate, spectator/eliminated/disabled viewers, online WS
  auto move once and no auto on multi-move). Added animation-gating test to
  `diceIntegration.test.tsx` (passes). Existing flow tests updated for
  auto-move (`app.test.tsx`, `matchRoom.test.tsx`). `tsc --noEmit` clean;
  `ui.test.tsx` 47/48 (known stale board geometry); `diceIntegration` 11/12
  (known stale rolling move-option expectation).
- **Next:** commit after review.

## Previous task (2026-12-30): Online voice chat (WebRTC mesh + match-socket signalling) — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Scope:** optional live voice chat between participants of the same online
  match (lobby and battle). Games/permissions/state untouched by signalling.
- **Backend:** `protocol.py` strict `VoiceSignalPayload` (`offer|answer|ice|
  hello|bye|mute`, `extra="forbid"`, per-signal required fields, ICE subset
  max 4096 chars, `INVALID_VOICE_PAYLOAD`); `hub.py` `connections_for_player`,
  `relay_voice_signal`, `mark_voice_active/inactive`, `is_voice_active`,
  voice-only disconnect `bye`; `router.py` `voice_signal` route, self-target
  rejection, `VOICE_TARGET_OFFLINE`, disconnect bye in `_finalize_disconnect`.
- **Frontend:**
  - `types/index.ts`: voice signal request/payload/candidate types and
    `voice_signal` server message.
  - `services/realtime.ts`: `MatchSocket.sendVoiceSignal` (open-socket only)
    and `onVoiceSignal` dispatch (malformed frames ignored, cursor untouched).
  - `features/online/useMatchChannel.ts`: `sendVoiceSignal`,
    `subscribeVoiceSignals`; voice error codes never clear pending actions or
    trigger gameplay error banners.
  - `features/online/useVoiceChat.ts` (new): explicit-join `getUserMedia`
    prompt, friendly denied/unsupported/no-device/busy errors, deterministic
    offerer (smaller player id offers), hello/offer/answer/ICE buffering,
    remote stream map, mute broadcast, bye/stop/unmount/match-switch cleanup,
    reconnect re-hello + re-offer, `VITE_VOICE_ICE_SERVERS` override with
    public STUN default.
  - `features/online/VoiceChatControl.tsx` (new): Join/Retry voice, active
    status + connected peer count, Mute/Unmute, Leave, inline error notice,
    hidden remote `<audio>` sinks. Injected via `headerExtra` slot in
    `GameScreen.tsx`/`LobbyView.tsx` from `OnlineMatchRoom.tsx` (participant
    names/other-player availability; stops voice if match is CANCELLED).
  - `styles/app.css`: voice control/notice/audio-sink styles + narrow-screen
    notice positioning.
- **Verification:** Backend `pytest tests/unit/test_realtime_ws.py` 11/11
  (incl. 2 new voice relay/validation/isolation/state-immutability and
  active-voice-disconnect tests). Frontend `tsc --noEmit` clean; `vite build`
  succeeds (existing chunk-size warning); `voiceChat.test.tsx` 9/9;
  `realtime.test.ts` passes; `matchRoom`/`ui` only known baseline stale
  geometry/dice failures.
- **Docs:** `docs/architecture/multiplayer.md` and
  `.claude/knowledge/multiplayer-architecture.md` updated.
- **Next:** commit after review. No TURN server bundled (restrictive NATs may
  fail; configure `VITE_VOICE_ICE_SERVERS` with TURN for production); live
  mic/audio not verified in a real browser in this environment.

## Previous task (2026-12-30): Game sound effects (dice roll + per-step coin movement) — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Dice + coin sound revision (2026-12-30):** both now use resonant wooden-board knocks built only from filtered-noise events (no pitched tones, no highpass hiss, no plastic tick). Dice roll: faint low wooden roll sweep + 12 momentum-decaying contacts, each stacking a rounded low wood body (~365Hz, bandpass Q 3.1), a hollow woody tock (~2.05x, Q 3.8), a soft upper contact transient while bounces have energy, and a low board resonance (~165Hz lowpass) on heaviest hits/final settle; face value slightly shifts resonances, deterministic jitter per contact. Reduced-motion dice settle is a single 4-layer wooden knock. Coin steps: one house/token-tuned wooden tap per hop at exact hop boundaries (3 noise layers: body bandpass Q 3.2, knock 2.05x Q 3.9, soft transient 3.9x Q 2.2), base pitch mapped from house root + token offset, final landing lower/longer/louder. `gameAudio.ts` noise envelope attack now `min(0.005, max(0.0012, duration*0.08))` for a fast percussive wood attack. Tests updated (`gameSoundPlans` 8, `gameAudio` 5, `gameSfxHook` 10 = 23/23 pass; `tsc` clean).
- **Scope:** synthesized WebAudio SFX for every authoritative dice roll and each
  authoritative coin-movement step, plus a persisted game-sound mute toggle.
  Presentation-only; no game rules/state/engine changes and zero audio assets.
- **New module `frontend/src/animations/gameAudio/`:**
  - `gameSoundPlans.ts`: pure `diceRollSoundPlan` (throw whoosh + 12 tumbling
    tone/click clacks inside `DICE_TIMING.totalMs`), `diceSettleSoundPlan`
    (single clack for reduced-motion/instant rolls), and `coinStepSoundPlan`
    (exactly one house/token-tuned landing tap per authoritative step at
    `(i + 1) * stepMs`, accented final step; count clamped to 64).
  - `gameAudio.ts`: zero-asset WebAudio engine with independent `dice` / `coin`
    source channels (so stopping/superseding one never cuts cinematics), shared
    master compressor/noise buffer, safe no-ops without WebAudio/autoplay, and
    persisted mute key `ludo-battle-arena.game-sfx.muted.v1`.
  - `useGameSfx.ts`: watches authoritative dice/coin animation sequences; plays
    once per sequence id, stops dice channel on result/fade/idle/resync, stops
    coin channel when movement clears/supersedes, unlocks context on real user
    gestures, cleans up on unmount, exposes `muted/setMuted/toggleMuted`.
- **UI:** `GameScreen.tsx` calls `useGameSfx({ dice, coinMovement })` and adds
  header button `data-testid="game-sound-toggle"` ("Sound on"/"Sound off",
  `aria-pressed`, accessible labels) in `.game-header__aside`.
- **Tests added:** `gameSoundPlans.test.ts` (plan safety/counts/timing/voice
  distinctness/determinism), `gameAudio.test.ts` (fake AudioContext channel
  isolation/supersede/mute/no-WebAudio safety), `gameSfxHook.test.tsx` (dice,
  coin, mute, unlock, cleanup, GameScreen toggle + authoritative roll trigger).
- **Verification:** `tsc --noEmit` clean; `vite build` succeeds (existing >500 kB
  chunk warning only); focused `gameSoundPlans` + `gameAudio` + `gameSfxHook` =
  **23/23 pass**; `localGameOrientation` 3/3; `ui.test.tsx` only known baseline
  geometry failure; `characterCoins` only 2 known baseline geometry failures;
  `diceIntegration` existing 1 failure (`move-option`) reproduces with SFX hook
  removed (baseline stale 60-cell fixture), unrelated to this change.
- **Next:** commit after review; optional future polish: nontrivial sound choice
  for coin moves when reduced motion disables movement animation.

## Previous task (2026-12-30): Frontend login/profile/Online Arena UX rework — IMPLEMENTED & VERIFIED LOCALLY (uncommitted)
- **Scope:** standalone login page, home-first landing for persisted sessions,
  dedicated profile page, non-blocking 30-minute recent-battle discovery in
  Online Arena, logout moved out of header/hub account panel to profile page.
- **Changes:**
  - `App.tsx`: explicit screens `login | home | local | online | profile`;
    initial screen is `login` without a persisted session, `home` with one;
    login -> home; logout/expiry -> login; protected screens guarded by session.
    Header nav only shown when signed in; user chip is a button opening Profile
    (no Sign out in header).
  - `AuthPanel.tsx`: rendered as the dedicated login screen; redesigned with an
    interactive "six houses" banner showcase (HouseSigil medallions, hover/tap
    spotlight for house motto + battle cry, tints the nebula through
    `onHouseFocus`) and a crest-themed sign-in card. No login UI inside Online
    Arena. Verified with headless Chrome screenshots at 1440px and 560px.
  - `features/profile/ProfileScreen.tsx` (new): polished profile page with
    avatar/identity, display-name edit, avatar upload/delete, career stats,
    active-session list/revoke, logout-all confirmation, and Sign out.
  - `OnlineArea.tsx`: no auto-restore/auto-room entry; discovers active match
    non-blockingly on entering Online Arena; only offers `LOBBY`/`IN_PROGRESS`
    matches updated within the last 30 minutes (vs `server_time`, fallback now);
    clears stale hints; 401 -> session expired; errors show retry banner while
    hub stays usable; explicit rejoin passes match to room.
  - `OnlineHub.tsx`: removed account/security panel and inline auth; added
    `active-battle-card` (Rejoin battle / Create a new match), checking banner,
    retryable error banner, and "Player profile" link. Existing quick/create/join
    and recent-list flows unchanged.
  - `styles/app.css`: styles for user-chip button, active-battle card, profile
    banner/stats/layout/responsive.
  - Tests updated/added: `onlineArea.test.tsx` (login -> home, persisted session
    lands home and only checks active battle inside Online Arena, retry banner,
    rejoin card vs new match, >30-min stale match ignored, cancellation flows),
    `app.test.tsx` (signed-in home render, nav, profile chip logout, expiry ->
    login), `phase4.test.tsx` (profile page replaces hub account panel).
- **Verification:** `tsc --noEmit` clean; `vite build` succeeds (existing >500 kB
  chunk warning only); targeted Vitest (`onlineArea`, `phase4`, `app`, `hub`,
  `apiAuth`) = **62/63 pass**, the only failure being the pre-existing stale
  LocalGame seeded dice test in `app.test.tsx` (same as baseline).
- **Next:** commit the UI rework after review; consider adding a backend helper
  if server-side 30-minute filtering is later desired (currently frontend-only).

## Previous task (2026-12-29): Phase 4 production hardening — IMPLEMENTED & VERIFIED LOCALLY (committed e0ec68c)
- **Scope:** MongoDB persistence/auth/sessions, match lifecycle + durable worker,
  presence/recovery, stats projection, logging/observability, avatar upload,
  backup/migration scripts, focused tests, frontend UX. Existing IDs, live
  functionality, history and API/WS compatibility preserved.
- **Backend:**
  - Canonical identity remains `players.player_id` as `user_id`; legacy empty
    `users` collection untouched. Auth uses hashed refresh-token session families
    with rotation, reuse revocation, session list/revoke, logout-all, account
    status checks, shared rate limits; legacy `refresh_tokens` untouched.
  - Standalone-Mongo design (no transactions/change streams): atomic conditional
    updates, unique indexes, idempotent projections/jobs, leader lease, atomic
    job claims, reconciliation sweep.
  - `MatchService` policies: 60s turn timeout, 60s reconnect grace, 5min offline
    elimination, independent reconnect/elimination timers, offline turns skipped
    at 60s, teammate continues, team eliminated only when all members eliminated,
    last eligible team wins. Waiting expiry 10min; all-offline abandon 2min
    (reconnect cancels); 2h max lifetime -> ranked `TIME_LIMIT` deterministic
    placements; 30min no-progress / no-eligible-team -> `ABANDONED` no winner/
    placements/stats; only `COMPLETED` ranked matches affect stats.
  - New `matches/worker.py` durable worker (lease, atomic claims, retry,
    retention), `matches/stats.py` idempotent Mongo stats projection,
    `authentication/session_repository.py`, `core/observability.py`
    (counters/error events/indexes, `/health/db`, `/metrics`), GridFS avatar
    upload/download/delete (`avatars` bucket, PNG/JPEG/WebP magic bytes, 2MB max,
    self-only), logging redaction (never tokens/passwords/hashes/email).
  - `scripts/migrate_phase4.py` (additive/resumable, `--dry-run` verified) and
    `scripts/backup_restore.py` (backup/verify/refuse unsafe restore verified).
    Realtime disconnect cleanup now unregisters synchronously and shields durable
    cleanup; presence connection leases added.
  - Tested: focused suite **113 passed** (auth/config/database, secure dice,
    realtime WS, matches_mongo, new Phase 4 unit/integration: lifecycle,
    worker/stats, auth sessions, avatar/observability, isolated local Mongo
    integration). Full backend failure set is **identical to HEAD baseline**
    (59 pre-existing stale 60-cell/old-rule failures); no new Phase 4 failures.
- **Frontend:**
  - Single-flight access-token refresh with 401 retry in `services/api.ts`;
    auth endpoints never auto-refresh; `session.ts` refresh hooks + subscriptions;
    `useMatchChannel` recovers on 401/WS `SESSION_EXPIRED`/`AUTH_EXPIRED` with
    single-flight refresh and reconnect; `OnlineArea` recovery keyed by player id
    so token rotation keeps active match.
  - GameScreen: abandoned state, spectator/eliminated banner, effective action
    permissions, offline/elimination countdowns, max-lifetime/no-progress
    countdowns, abandoned result card, player/team bold badges. LobbyView: waiting
    expiry countdown. OnlineHub: collapsible account/security panel (profile
    stats, display-name edit, avatar upload/delete, session list/revoke,
    logout-all). `resolveMediaUrl` prefixes server-relative avatars.
  - Verified: `tsc --noEmit` clean; `vite build` succeeds (existing chunk-size
    warning); full Vitest **409 passed / 33 failed** (442) with
    `VITE_API_BASE_URL=http://localhost:8000`; baseline HEAD is **395 / 33** (428),
    failing sets identical; new `src/tests/phase4.test.tsx` **14/14 pass**.
- **Pre-existing failures (unchanged from HEAD baseline, out of Phase 4 scope):**
  - Frontend 33: stale 60-cell vs actual 78-cell board geometry/route/fixture
    expectations (`board*`, `characterCoins`, `localEngine`, `safeCellLayout`,
    `tokenPosition`, `ui`, `app`, `matchRoom`, `diceIntegration`).
  - Backend 59: stale 60-cell board/route/old-rule engine expectations across
    `test_arena_*` plus 2 stale route/board-version assertions in
    `test_matches_api.py` / `test_matches_service.py`.
- **Environment/artifacts:** Use `backend\.venv\Scripts\python.exe`; run frontend
  tests with `VITE_API_BASE_URL=http://localhost:8000`; use `node` to invoke
  `tsc`/`vitest`/`vite` (PowerShell shims blocked). Tracked `backend/.tmp_gen.py`
  and `.tmp_probe.py` are existing tracked files (left untouched). Local Mongo
  reachable; deployed Render backend/DB and remote migration remain unverified
  (could not connect to deployed `/health`).
- **Next:** commit/review Phase 4 diff; verify deployed environment and run
  migration/backup there once access is approved; optionally address pre-existing
  60-cell stale tests separately.

## Previous task (2026-12-28): shared safe start/star cells + dynamic token layout — DONE (verified, white-screen clear)
- Backend (present on disk, verified): `board.py` shared-safe predicates
  (`is_start_cell`, `is_star_cell`, `is_shared_safe_cell`); `movement.py`
  shared start/star = shareable/no capture/no block, base exit never blocked by
  opponents, home-safe gateway still blocks opponents, normal cells capture
  opponents (and teammates under FF) excluding the mover. Added
  `tests/unit/test_arena_shared_safe_cells.py` (6 tests, all pass).
- Frontend parity: `localEngine.ts` now uses `isSharedSafeCell` — base exit
  ignores opponent occupants, shared start/star never block/capture, gateway
  still blocks opponents, own stacking/capture logic unchanged. Updated the 3
  old-rule localEngine tests; all 3 pass.
- Fixed capture log key mismatch: `format.ts` reads
  `captured_team_id ?? team_id` for `TokenCaptured`/`FriendlyFireCapture`
  (was showing "Unknown house"); format tests 12 pass incl. new key.
- Dynamic per-token layout (`tokenLayout.ts`) wired in `Board.tsx`; scaled
  hit target/halo/finished ring/badge by token `scale`, 3D selection effect
  scaled by `actor.scale`; non-interactive hit circles are `pointer-events:
  none` so they cannot intercept clicks. New `tokenLayout.test.ts` (6 pass,
  no-overlap/inside-cell/24-token 6x4 shared grid) and
  `HouseCharacterCoin.test.tsx` (2 pass); shared-cell layout test added to
  `characterCoins.test.tsx`.
- Verification: `tsc --noEmit` clean; `vite build` completes (existing
  chunk-size warning only). Full vitest: 249 passed / 37 failed (286), with
  remaining failures pre-existing stale 60-cell geometry/fixture tests
  (`board*`, `ui`, `safeCellLayout`, `tokenPosition`, stale localEngine finish
  tests, etc.) — no failures in the new/updated shared-cell, format, layout,
  coin-scale tests. Backend targeted 6 files: 52 passed / 40 failed out of 92
  (all 40 failures are pre-existing stale 60-cell/old-rule expectations).
  Real Chrome 1440x1000 DPR 2 (`verify-final.png`): 24 tokens, 1 canvas,
  18 rolls / 8 moves, 0 runtime errors, no white screen, log has no
  "Unknown house" text (0 captures occurred in that 18-roll run, so capture
  wording is covered by unit tests).

## Previous task (2026-12-28): VALKYRIE/NORTHWOLF terrain retheme + WebGL sharpness — DONE
- VALKYRIE ground is now a clear light-blue celestial sky with defined white
  cumulus cloud banks, wind swirls, golden orbit rings and stardust (base
  `#2f6fbe`, centre `#8fc4f4`).
- NORTHWOLF ground is now alpine grass green with irregular ragged snow sheets
  (multi-harmonic outlines, cool blue drop shadows, white/ice gradients) and
  green grass lanes showing between; 3D snow-drift props reduced to 2+3 low
  ridges so painted snow/grass reads clearly.
- Blur fixes: raised `MAX_DEVICE_PIXEL_RATIO` 1.75 -> 3 and
  `LOW_END_DEVICE_PIXEL_RATIO` 1 -> 1.5 (native HiDPI backing store for the
  3D canvas); `.game-screen` fadeUp now `backwards` fill so no lingering
  transform layer wraps the WebGL canvas; biome terrain map now uses mipmaps +
  anisotropy 8 and bump maps anisotropy 8.
- Verified: `tsc --noEmit` and `vite build` pass; focused 5 test files 44/47
  (3 pre-existing stale lane/fixture failures in characterCoins/diceIntegration);
  full vitest 237 passed / 40 failed (same pre-existing stale geometry/fixture
  failures as baseline 234/40, plus the 3 terrain/biome tests); real Chrome at
  1440x1000 dpr 2 showed canvas backing 1452px for 726 CSS px (ratio 2.0) and
  `.game-screen` transform `none`; screenshots `v3-valkyrie.png`,
  `v6-northwolf.png`, `v6-board.png`.

## Previous task (2026-12-28): full-polygon themed biome fill for all six houses — DONE
- Added `houseMiniatureBiomeLayout.ts` (real wedge + coin anchors mapped into
  each miniature's local ground plane) and `biomeTerrain.ts` (triangulated
  full-polygon terrain mesh + deterministic `BiomeSitePlanner` that keeps props
  inside the wedge, outside the centrepiece footprint and clear of all four
  coin markers on screen).
- Added runtime canvas biome ground maps (`biomeTerrainTexture.ts`) painted per
  house and UV-mapped over the wedge with coin cut-outs (`alphaTest`), so flat
  SVG house color is gone. `BoardHouses.tsx` now fills sectors with neutral
  `BOARD_PALETTE.houseBase`; house identity remains on slot circles/strokes.
- Added per-house biome prop generators under `components/miniatures/biomes/`:
  VALKYRIE cloud banks/shrines/prayer spires/golden sky-galley (centrepiece
  enlarged to 0.81/0.79/0.86); DRAKONIS lava-moat map + basalt bridge, broken
  watchtowers, spires, pines, braziers, crystals; NORTHWOLF snow drifts, igloos,
  snowmen, snow pines, ice spires, lanterns; ELDERGROVE mushroom houses, extra
  trees, berry bushes, flowers, mossy stones, spirit lanterns; ARCANUM portal
  shrines, orrery pedestals, rune monoliths, crystal clusters, lamps; IRONCLAD
  skiffs, buoys, sea stacks, coral gardens, kelp beds, treasure chests, crates.
- `houseMiniatures.test.ts` expanded to 7 tests (terrain area coverage,
  prop clearance/inside-wedge, neutral SVG sector fill). Verified: focused 3
  files 11 passed; `tsc --noEmit` and `vite build` pass (existing chunk-size
  warning); full vitest 237 passed / 40 failed (same pre-existing stale
  geometry/fixture failures as baseline 234/40); browser-verified all six
  houses in real Chrome with per-house close-ups + full board.

## Previous task (2026-12-28): six 3D house miniature dioramas — DONE
- Added six unique procedural Three.js dioramas rendered inside the existing
  character-coin Canvas via `HouseEnvironment3D.tsx` (VALKYRIE celestial
  cathedral, DRAKONIS volcanic citadel, NORTHWOLF frozen keep, ELDERGROVE
  living tree sanctuary, ARCANUM crystal fortress, IRONCLAD ocean bastion).
- Pure deterministic generators under `components/miniatures/` merge geometry
  per PBR material; placement/transform come from real house polygons and the
  shared camera projection. Silhouettes stay clear of all four coins.
- Added `houseMiniatures.test.ts` (config uniqueness, finite/material-complete
  geometry, projected coin clearance). `tsc --noEmit` + `vite build` pass;
  focused tests 6 passed; full suite 234 passed / 40 failed (pre-existing stale
  60-cell expectations; no new failures). Browser-verified all six houses with
  full-board + per-house screenshots.
- Retired old `DrakonisCitadel.tsx`; restored missing corridor slots in
  `boardGeometry.ts` (white-screen fix).

## Previous task (2026-12-27): character-based coin visual upgrade — DONE — DONE
- Visual-only character upgrade: 24 unique fantasy characters (6 houses x 4
  fixed roles: token index 0 fighter, 1 wise, 2 ruler, 3 healer). House IDs,
  names, colours, token IDs, movement/capture rules, geometry, API/DB sync
  untouched.
- Added `frontend/src/animations/coins/` (`characterRegistry.ts`,
  `HouseCharacterCoin.tsx`, `characterCoin.css`, `index.ts`) and exported from
  `animations/index.ts`; `Board.tsx` token loop now renders
  `HouseCharacterCoin`, resolving every token through the registry.
- Added 24 transparent 768x768 WebP assets under
  `frontend/public/assets/characters/{valkyrie,drakonis,northwolf,eldergrove,arcanum,ironclad}/`
  plus original SVG art pipeline in `frontend/scripts/character-art/`.
- Honest limits: image-generation tool unavailable (`Invalid credential`), so
  assets are original vector-shaded 2.5D illustrations, not true 3D renders
  and not AI-generated; they are non-placeholder and replaceable file-for-file.
- Pending product confirmation: theme-derived gender defaults for DRAKONIS
  (male dragonborn), ELDERGROVE (female dryads), ARCANUM (female high elves),
  IRONCLAD (male dwarves), recorded as
  `genderBasis: "theme-default-pending-confirmation"`.
- Verified: 12 new tests pass (`characterCoins.test.tsx`); `tsc` + build pass
  (dist copies 24 WebP); full suite 217 passed / 37 failed (baseline 205/37,
  same pre-existing unrelated failures); dev preview screenshot checked base
  slots + movable/selected/stacked/lane/finished states.
- Docs: `docs/game-design/CHARACTER_DESIGN_SPEC.md` (§1-9) and
  `.claude/knowledge/frontend-character-coins.md`.

## Previous task (2026-12-27): temporary dice overlay fade-out/hide lifecycle — DONE
- Dice lifecycle is now `IDLE -> ROLLING -> BOUNCING -> SETTLING ->
  RESULT_DISPLAYED (450 ms hold) -> FADING_OUT (280 ms fade + 0.84 scale) ->
  HIDDEN`. HIDDEN unmounts the WebGL scene; temporary sequence/display state
  is cleared; duplicate/stale timer guards and next-roll reuse verified.
- Board overlay is hidden in IDLE/HIDDEN; existing right-panel
  `Rolled <strong data-testid="dice-result" ...>` result remains visible with
  unchanged text; coin selection works once hidden.
- Verified: 29 dice tests pass; `tsc --noEmit` + build pass; full suite 205
  passed / 37 failed (all pre-existing unrelated board/env tests). Details in
  Checkpoint 8 and `.claude/knowledge/frontend-3d-dice.md`.

## Previous task (2026-12-27): on-board 3D dice roll redesign — DONE
- Replaced the fixed sidebar 3D die with a board-space overlay inside
  `.board-surface` (`.board-dice-layer`), keeping the single `data-testid="dice"`
  contract and 2D fallback.
- Added seeded board-space trajectory (`diceTrajectory.ts`), calibrated camera
  homography (`boardProjection.ts`), tumble/support helpers (`diceMotion.ts`)
  and yawed resting orientations. Authoritative value always determines final
  face; no backend/game-rule changes.
- Verified: 27 dice tests pass; `tsc --noEmit` + `npm run build` pass; existing
  36 unrelated board/env failures unchanged (one extra `onlineArea` flake in
  parallel full run passes in isolation). Details in
  `.claude/memory/CHECKPOINTS.md` Checkpoint 7 and
  `.claude/knowledge/frontend-3d-dice.md`.

## Task
Ludo Battle Arena master autonomous build (Phases 3-9) under the adopted
baseline: G-2 Balanced 60, H-1 house suggestions, P-01 IDs/pairing, Parts B-E.

## Status (2026-12-25, latest)
- **Docs/status reconciliation: DONE.** Canonical `docs/architecture/LUDO_GAME_RULES.md`,
  Phase 2 package (banner + statuses), implementation plan banner and
  `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md` rewritten to use only
  `PRODUCT_CONFIRMED`, `PRODUCT_DEFAULT_ADOPTED`, `ENGINEERING_CONFIRMED`.
  Zero `NOT APPROVED` / `REQUIRES_PRODUCT_CONFIRMATION` statuses remain.
  `PHASE_3A_DISCOVERY_REPORT.md` untouched.
- **Phases 3-5 domain engine: COMPLETE (verified).**
  New pure-Python package `backend/app/game_engine/six_house/`:
  - `board.py` G-2 geometry (`BOARD_VERSION="g2-balanced-60-v1"`), `HOUSES`,
    `BALANCED_ACTIVE_HOUSES`, `BoardConfiguration`, `DEFAULT_BOARD`,
    `balanced_house_ids`, `validate_active_houses`.
  - `errors.py`, `models.py` (House/Team/Player/Token/GameState/
    MatchConfiguration/PlacementRecord, TokenState, TurnPhase, BonusSource,
    PlacementMethod), `dice.py` (SplitMix64 state RNG, EngineDice, ScriptedDice),
    `events.py` (DomainEvent/EventType/EventEmitter), `bonus.py`, `movement.py`
    (evaluate_move single predicate + legal_move_options + capture prediction),
    `scheduler.py`, `invariants.py`, `serialization.py`, `engine.py`
    (ArenaEngine: create_match, roll_dice, move_token, skip_turn, abandon_team,
    terminate_match; Action/Creation results with events), `scenarios.py`
    (test helpers incl. `at_cell`, `new_match`, `set_turn`, `place_tokens`,
    `on_track`, `in_lane`, `finished`, `base`, `roll_and_move`).
  - Legacy engine modules/tests untouched.
- **Tests: 181 passed** (`pytest -q -p no:warnings`): legacy 64
  (auth 28, database 19, board 5, dice 5, movement_and_turn 4, rules 3) + new
  117: `test_arena_board.py` 16, `test_arena_engine_core.py` 42,
  `test_arena_capture_ff_bonus.py` 14, `test_arena_scheduling_and_lifecycle.py` 23,
  `test_arena_serialization_and_simulation.py` 22 (full-match simulations
  incl. 6 duo teams w/ FF; ~10.6s for that file).
- **Phase 6 backend: NOT STARTED yet** (Mongo repositories, match service/API,
  matchmaking, idempotency, audit). Then Phase 7 WS/presence/auto-skip, Phase 8
  frontend, Phase 9 hardening/E2E/docs.

## Next step
Implement Phase 6 backend: Mongo-backed match store (matches, match_events,
match_actions idempotency, matchmaking_queue, audit_logs) + in-memory repo for
tests, MatchService using ArenaEngine with optimistic concurrency (state_version)
+ per-match lock, HTTP endpoints under `/api/v1/matches` (create local/private/
public matchmaking, get state/events, roll/move/skip/abandon/terminate,
placements/results), invite codes, H-1 deterministic house assignment,
preserve existing auth/players modules and all 64 legacy tests. Phase 7: WS
endpoint `/api/v1/ws/matches/{match_id}?token=...`, presence + 60s auto-skip
sweeper. Phase 8: fix `frontend/tsconfig.node.json` (`composite: true`), UI +
Vitest tests. Phase 9: E2E, concurrency, docs/deploy verification.
