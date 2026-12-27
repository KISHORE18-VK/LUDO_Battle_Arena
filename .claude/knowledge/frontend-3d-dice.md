# Frontend 3D Dice Overlay (2026-12-27)

Authoritative backend results are never generated, inferred or altered on the
client. The 3D dice is a presentation layer that animates towards the result
already supplied by game state / `DiceRolled` events.

## Location and layering
- All animation code lives under `frontend/src/animations/`
  (`shared/` generic phase constants + timing utilities, `dice/` dice module).
- `GameScreen` wraps the board SVG in `.board-surface` (`position: relative`,
  `aspect-ratio: 1/1`, matching the 600x600 `viewBox`) and renders the dice
  inside `.board-dice-layer`, an absolutely positioned overlay above the artwork
  with `pointer-events: none`. There is no sidebar/corner dice container.
- The `Dice3D` component keeps the existing DOM contract exactly once:
  `data-testid="dice"`, `data-value`, `aria-label`, classes
  `dice dice--lg` (+ `dice--3d`, `dice--rolling`, `dice--error`). Without
  WebGL (jsdom, old browsers, renderer failure) it falls back to the legacy 2D
  `<Dice>` SVG with the same attributes.

## Board coordinate mapping
- `constants/diceConfig.ts` imports the board's own `BOARD_SIZE`,
  `BOARD_CENTER`, `OUTER_HEX_RADIUS`, `OUTER_HEX_APOTHEM` from
  `features/game/board/boardGeometry`, plus the calibrated perspective camera
  `DICE_CAMERA` (fov 40, position [0, 3, 1], target [0, 0, 0.05]).
- `utils/boardProjection.ts` builds the ground-plane homography from the
  camera view-projection matrix and inverts it so any board SVG pixel maps to
  the exact world ground point the camera projects back onto that pixel. The
  die's contact point therefore lands on the correct board pixel at every
  viewport size while the cube keeps real perspective/depth.
- `utils/diceTrajectory.ts` builds a deterministic roll plan from the sequence
  id via `seededFraction` (no `Math.random()`): randomized throw start in the
  lower safe band, direction/distance/curve, launch arc, 2-4 decaying bounces,
  friction-slowed horizontal progress and final slide. All poses are clamped to
  `DICE_BOARD`'s safe hexagon (outer hexagon inset by `safeInset` px), and
  `DICE_MAX_LIFT` keeps projections/tumbling inside the visible boundary.
- `utils/diceMotion.ts` handles multi-axis deterministic tumble plus final
  quaternion slerp onto `getRestingOrientation(value, yaw)`. The resting yaw
  rotates the die around the vertical axis, so the top face is always the
  authoritative value while the silhouette is never screen-aligned.
- `DiceCanvas` maps pose → ground via the projection, lifts the centre by
  `lift + getCubeSupportHeight(quaternion, size)` so corners never clip through
  the board, and follows the die with a canvas contact shadow plus a
  shadow-catching plane for the directional light.

## Lifecycle and rendering
- `useDiceAnimation`: `IDLE -> ROLLING -> BOUNCING -> SETTLING ->
  RESULT_DISPLAYED -> FADING_OUT -> HIDDEN` (plus `ERROR` for invalid results
  or render failures). Roll timers run at 850/1180/1450 ms (total 1450 ms
  inside the 1.2-1.8 s window); the settled face is held for
  `DICE_TIMING.resultHoldMs` (450 ms), then fades for `fadeOutMs` (280 ms)
  before entering `HIDDEN` and clearing the temporary sequence/display state.
  `isAnimating` is true only for ROLLING/BOUNCING/SETTLING (gameplay unlocks
  as soon as the result is displayed); `isVisible` covers ROLLING through
  FADING_OUT. Handles duplicate roll suppression (same roll key rejected
  through result/fade/hidden), supersede by newer roll key (cancels pending
  hide timers via generation guard), invalid values → ERROR, reduced-motion
  instant result then fade/hide, `finishNow` (settles then holds/fades),
  `cancel`, `reset`, tab visibility/pagehide and unmount cleanup.
- `useAuthoritativeDiceAnimation`: detects only new authoritative roll
  transitions (`roll_count` advance or newer `DiceRolled` event beyond state
  snapshot), ignores historical backfill/reconnect/version jumps, settles on
  turn change/match end/disconnect/error. `GameScreen` gates token clicks,
  moves, skip and roll while animating, and passes the board face value
  (authoritative state or held sequence value during RESULT_DISPLAYED/
  FADING_OUT, e.g. no-legal-move rolls where state `dice_value` is null) to
  `Dice3D`.
- Temporary overlay behavior: `Dice3D` keeps the single `data-testid="dice"`
  wrapper for the DOM contract but only mounts `DiceCanvas` during visible
  phases (`ROLLING`..`FADING_OUT`). `FADING_OUT` fades the overlay opacity via
  CSS (`--dice-fade-ms`) while `DiceCanvas` eases the 3D die scale down to
  0.84; `HIDDEN` unmounts the Canvas entirely (no idle/background GPU work,
  R3F disposes renderer/scene, actors dispose pip geometry/material and shadow
  texture). The next roll remounts a fresh scene with the same deterministic
  trajectory. Without WebGL the 2D `<Dice>` fallback follows the same
  phases (hidden in IDLE/HIDDEN, fade/scale on FADING_OUT).
- Result retention: the existing right-hand `turn-card__dice-info` panel
  keeps showing `Rolled <strong data-testid="dice-result"
  data-value={state.dice_value} aria-label="Dice result: N">{state.dice_value}
  </strong>.` in `AWAITING_MOVE`; no new result state or duplicate display was
  added. Existing `ui.test.tsx` exact text expectation is preserved.
- `DiceCanvas` uses demand frameloop while holding the settled result,
  always-on only during active and fading phases, caps DPR adaptively
  (`getAdaptiveDpr`), and reports WebGL context loss / renderer errors to the
  ERROR-safe fallback path.

## Tests
- `src/tests/diceAnimation.test.tsx`: orientation/opposite/pip/slerp contracts,
  timing window (including result hold 400-500 ms and fade duration), yaw
  resting orientation, deterministic/varied roll plans, hex containment of
  sampled tumbling silhouettes via the calibrated projection, camera
  round-trip, support height, full lifecycle/timers, duplicate-key rejection
  through result/fade/hidden, supersede cancelling pending hide callbacks,
  reduced-motion fade/hide, tab visibility/unmount cleanup and no-WebGL DOM
  contract (20 tests).
- `src/tests/diceIntegration.test.tsx` (mocks WebGL + `DiceCanvas`): overlay is
  inside `.board-surface` not the sidebar, single `data-testid="dice"`,
  authoritative roll transitions, gating/unlock timing, RESULT_DISPLAYED hold,
  FADING_OUT canvas still mounted, HIDDEN canvas unmounted + board unobstructed +
  coin selection still works + result retained in panel, no-legal-move event
  roll, historical backfill ignored, reconnect snap, completion/turn change,
  error → ERROR → IDLE, reduced motion, unmount cleanup (9 tests).
- Pre-existing unrelated suite failures (board migration/geometry and env URL
  expectations) remain untouched.
- Verification (2026-12-27): 29 dice tests pass; `npx.cmd tsc --noEmit` and
  `npm.cmd run build` pass (380 modules, JS 1,101.22 kB / gzip 309.02 kB,
  >500 kB chunk warning only); full suite 205 passed / 37 failed with failures
  limited to pre-existing unrelated board/geometry/hub/localEngine/matchRoom
  expectations (no dice/GameScreen/WS lifecycle regressions). No real-browser
  WebGL visual/E2E capture was performed in this environment.
