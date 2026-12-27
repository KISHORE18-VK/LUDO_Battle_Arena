/* Pure per-cell movement timeline for character miniatures.
 *
 * A CoinPath is built from the engine's authoritative ordered `steps`:
 *   from  -> the token's origin (base slot or previous cell)
 *   cells -> one board-pixel centre per authoritative step, in order
 * The evaluator never decides where a piece goes. It only answers "where is
 * the piece at time t" so the 3D layer can render exactly N cell hops for a
 * move with N steps, landing on every cell centre in between. */

import { clamp, easeInOutCubic, lerp } from "@/animations/shared/animationUtils";
import { COIN_MOVEMENT } from "../constants/coinAnimationConfig";

export interface CoinBoardPoint {
  x: number;
  y: number;
}

export interface CoinPath {
  /** Origin board-pixel anchor before the first step. */
  readonly from: CoinBoardPoint;
  /** Ordered destination cell centres: one entry per authoritative MoveStep. */
  readonly cells: readonly CoinBoardPoint[];
  /** Duration of one cell hop. */
  readonly stepMs?: number;
  /** Landing bounce/settle duration after the final cell. */
  readonly settleMs?: number;
}

export interface CoinPathOverrides {
  /** Visual origin override (e.g. exact previous stacked anchor). */
  readonly start?: CoinBoardPoint;
  /** Visual destination override (e.g. stacked/anchor position in final state). */
  readonly end?: CoinBoardPoint;
}

export type CoinMovePosePhase = "travel" | "settle" | "done";

export interface CoinMovePose {
  readonly phase: CoinMovePosePhase;
  /** Board SVG pixel position of the miniature's base centre. */
  x: number;
  y: number;
  /** Vertical hop height in model units (1.0 = character height). */
  lift: number;
  /** Landing squash amount; 0 = none, 0.075 = 7.5% compression. */
  squash: number;
  /** Subtle airborne vertical stretch; 0 = none. */
  stretch: number;
  /** Destination step currently being approached (0..N; N once settled). */
  stepIndex: number;
  /** Progress within the current hop / settle (0..1). */
  progress: number;
}

/** Total visible duration for a move with `stepCount` authoritative steps. */
export function coinMoveDurationMs(
  stepCount: number,
  stepMs: number = COIN_MOVEMENT.stepMs,
  settleMs: number = COIN_MOVEMENT.settleMs,
): number {
  const steps = Math.max(1, Math.trunc(stepCount));
  return steps * stepMs + settleMs;
}

/** Build a path from the authoritative origin and ordered step centres. */
export function createCoinPath(
  from: CoinBoardPoint,
  cells: readonly CoinBoardPoint[],
): CoinPath {
  return {
    from: { x: from.x, y: from.y },
    cells: cells.map((cell) => ({ x: cell.x, y: cell.y })),
  };
}

function resolvePoints(path: CoinPath, overrides?: CoinPathOverrides) {
  const count = path.cells.length;
  const start: CoinBoardPoint = overrides?.start ?? path.from;
  const destinations: CoinBoardPoint[] = path.cells.map((cell, index) =>
    index === count - 1 && overrides?.end ? overrides.end : cell,
  );
  return { count, start, destinations };
}

function pointAt(
  start: CoinBoardPoint,
  destinations: readonly CoinBoardPoint[],
  index: number,
): CoinBoardPoint {
  return index < 0 ? start : destinations[Math.min(index, destinations.length - 1)];
}

/**
 * Evaluate the miniature pose at `elapsedMs` since the move started.
 *
 * - Travel: exactly `cells.length` hops. Hop i travels from the previous
 *   cell centre (or `from`) to `cells[i]`; at every hop boundary the pose is
 *   exactly on that destination cell centre with zero lift.
 * - Settle: the base stays on the final cell while a short landing squash and
 *   small rebound decay to rest.
 * - Done: static pose on the final cell with lift/squash/stretch all zero.
 */
export function evaluateCoinMove(
  path: CoinPath,
  elapsedMs: number,
  overrides?: CoinPathOverrides,
): CoinMovePose {
  const stepMs = Math.max(1, path.stepMs ?? COIN_MOVEMENT.stepMs);
  const settleMs = Math.max(0, path.settleMs ?? COIN_MOVEMENT.settleMs);
  const { count, start, destinations } = resolvePoints(path, overrides);
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;

  if (count === 0) {
    return {
      phase: "done",
      x: overrides?.end?.x ?? start.x,
      y: overrides?.end?.y ?? start.y,
      lift: 0,
      squash: 0,
      stretch: 0,
      stepIndex: 0,
      progress: 1,
    };
  }

  const travelMs = count * stepMs;
  const lastPoint = pointAt(start, destinations, count - 1);

  if (elapsed < travelMs) {
    const raw = elapsed / stepMs;
    const index = Math.min(count - 1, Math.floor(raw));
    const u = clamp(raw - index, 0, 1);
    const eased = easeInOutCubic(u);
    const from = pointAt(start, destinations, index - 1);
    const to = pointAt(start, destinations, index);
    const arc = Math.sin(Math.PI * u);
    return {
      phase: "travel",
      x: lerp(from.x, to.x, eased),
      y: lerp(from.y, to.y, eased),
      lift: COIN_MOVEMENT.hopHeight * arc,
      squash: 0,
      stretch: COIN_MOVEMENT.airborneStretch * arc,
      stepIndex: index,
      progress: u,
    };
  }

  if (elapsed < travelMs + settleMs) {
    const s = clamp((elapsed - travelMs) / settleMs, 0, 1);
    // One short decaying rebound plus a landing squash that decays to zero
    // before the settle ends, so the final frame is exactly at rest.
    const bounceWave = Math.sin(Math.PI * clamp(s / 0.68, 0, 1));
    const squashWave = Math.sin(Math.PI * clamp(s / 0.45, 0, 1));
    return {
      phase: "settle",
      x: lastPoint.x,
      y: lastPoint.y,
      lift: COIN_MOVEMENT.settleBounceHeight * bounceWave * (1 - s),
      squash: COIN_MOVEMENT.settleSquash * squashWave * (1 - s),
      stretch: 0,
      stepIndex: count,
      progress: s,
    };
  }

  return {
    phase: "done",
    x: lastPoint.x,
    y: lastPoint.y,
    lift: 0,
    squash: 0,
    stretch: 0,
    stepIndex: count,
    progress: 1,
  };
}
