# Frontend Capture & Victory Cinematics

Presentation-only module: `frontend/src/animations/coins/cinematics/`.
No gameplay rules, state, or backend contracts are changed. It only reads
authoritative match views / event batches already delivered to `GameScreen`.

## Integration points

- `frontend/src/features/game/GameScreen.tsx`: calls `useCinematicDirector`
  with the latest match view + event batch and mounts `CinematicOverlayHost`
  inside `.board-surface` (after `.board-dice-layer`). Covers local, online
  and spectator flows because every path renders `GameScreen`.
- `frontend/src/game/format.ts`: appends the deterministic quoted dialogue
  (`“…” — Character Name (House Role).`) to the battle-log sentence for
  capture/friendly-fire events when the payload identifies the actor. Legacy
  payloads and legacy log wording remain unchanged.

## Data & pure logic

- `houseCinematicIdentity.ts` — six fixed house identities (palette, VFX
  language, atmosphere, impact shape, particles, four role characters each).
- `roleMatchup.ts` — all 16 attacker-role × victim-role pairings with verb /
  move name / clash framing; role props and victory poses.
- `captureDialogue.ts` — 24 characters × (4 victim roles + friendly fire +
  victory) = 144 authored lines, 2–10 words, one sentence; 6 house victory
  declarations with `{house}` placeholder; deterministic selectors; typed IDs
  and safe fallbacks.
- `cinematicTriggers.ts` — pure resolver: `TokenCaptured` /
  `FriendlyFireCapture` (supports current + legacy payload keys, derives token
  indices from `:token:N` suffixes, falls back to house/base anchors when the
  victim is already at BASE), `TeamCompleted` place 1, `TeamPlaced` place 1,
  `MatchFinished` winner; emits sorted descriptors (captures before champion
  victory, at most one podium salute per batch). Podium tiers for places 2+.
- `cinematicTypes.ts` — descriptor/duration timing constants (`CINEMATIC_TIMING`).
- `cinematicAnchors.ts` / `cinematicEffects.ts` — board-percentage anchors and
  deterministic procedural particle layouts (no `Math.random`).

## Runtime

- `useCinematicDirector.ts` — baselines on mount, match switch, closed
  connection; ignores historical/resync events; dedupes descriptor keys;
  queues sequentially with transition gap; clears on version jump / hidden tab;
  exposes skip, mute, and accumulated reduced-motion preference; never blocks
  input.
- `components/CinematicOverlayHost.tsx` — overlay host; aria-live
  announcement, Escape-to-skip, mute toggle persisted at
  `ludo-battle-arena.cinematics.muted.v1`, optional WebAudio cues, camera-shake
  attributes on `.board-surface`, full cleanup of timers/audio/listeners.
- `CaptureCinematicOverlay.tsx` / `VictoryCinematicOverlay.tsx` +
  `CinematicArt.tsx` / `CinematicControls.tsx` — DOM/SVG overlay components.
  Capture overlays also render `CinematicCharacter.tsx` (24 roster SVG
  characters with `cast` / `caged` moods, house headgear + role props) and
  `HouseRealm` (six house skyline silhouettes) inside a character-coin capture
  theatre: attacker coin flips in, ruler/standard telekinetic beam + waves +
  sparks + crown seal, victim coin is lifted, jailed behind house-crested
  bars/lock with orbiting dizzy stars, tears and a wail bubble. Existing message
  plates, spoken dialogue, mute/skip controls and the reduced-motion static
  tableau are retained.
- `styles/cinematics.css` — container-query-scaled choreography, house VFX,
  reduced-motion static composition, mobile ergonomics, camera-shake keyframes.
  The `.cine-capture-theatre` block owns the capture grid (row 1: coins/beam/
  jail; row 2: message plates), house realm art, telekinesis, jail and tears.

## Capture theatre choreography

`.cine-capture-theatre` (inside `.cinematic-duel`) is a 2-row CSS grid: row 1
holds the attacker coin rig (col 1), centre clash + force callout (col 2) and
the victim rig + jail + stars + tears + wail (col 3); row 2 holds the compact
attacker/victim message plates. `HouseRealm` silhouettes are bottom-anchored
in each half-stage. Ruler attackers add `.cinematic-layer--royal-force` /
`.cine-capture-theatre--royal` (Royal Force / Royal Decree, crown seal + crown
echo); non-rulers use Telekinesis / Mind Over Chain. Friendly fire adds
`--friendly` with Ally Rebuke / Oww! / ALLY jail plate. Reduced motion freezes
the full tableau (stars, lock, tears included) via `.cinematic-layer--reduced`.
The extra victim palette custom properties (`--cine-victim-secondary`,
`--cine-victim-accent`, `--cine-victim-glow-rgb`) live in `houseStyleVars()`.

## Timing (ms)

Capture 3600 (friendly 3400, multi-victim 3000), victory 4600, podium 1900,
reduced-motion capture 2000 / victory 3400 / podium 1700, gap 140. The Skip
control dismisses a capture immediately. Dialogue
enters at ~53% of capture; victory declaration at ~12–52% of victory; roles
stagger from 12% with 7.5% steps.

## QA harness

`frontend/cinematics-preview.html` + `frontend/src/dev/cinematicsPreview.tsx`
mount the real `GameScreen` with `src/tests/fixtures/backendViews.json` and
append authoritative-shaped scene events (`?scene=opponent|friendly|victory|podium`).
Dev-only (not a Vite entry; excluded from `dist/`). `?nav=0` hides the preview
buttons; `?pace=N` (QA slow-motion) scales `CINEMATIC_TIMING` at runtime so
slow software compositing can freeze and capture mid-choreography frames without
changing production timings.

## Tests

- `frontend/src/tests/cinematics.test.ts` — dialogue completeness / word & sentence
  rules / determinism / placeholders, 16-pair matrix, resolver current + legacy
  payloads, dedupe/order/podiums, anchors/effects/audio helpers, battle-log
  suffix + legacy expectations.
- `frontend/src/tests/cinematicsOverlay.test.tsx` — capture overlay identity,
  houses, friendly fire, reduced motion, character coins / realms /
  telekinesis / jail / stars / tears, per-house + per-role art distinctness,
  victory champion + podium, host live region / shake / Escape / cleanup,
  director baseline/queue/dedupe/skip/finishNow/version jump/resync/match
  switch/mute persistence, and GameScreen integration (victim at BASE, friendly
  fire, victory, capture-before-victory).
