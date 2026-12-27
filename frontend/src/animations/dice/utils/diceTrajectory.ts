/* Deterministic, physics-inspired throw plan for the 3D die.
 *
 * All positions are authored in the board's own coordinate space: board SVG
 * pixels relative to the board centre (x right, y down). The plan is derived
 * purely from the roll sequence id via seeded fractions (no Math.random), so
 * every roll gets its own start, direction, distance, bounce pattern, yaw and
 * resting spot while remaining reproducible for tests. The authoritative face
 * value is never chosen here — it only drives the final orientation. */

import {
  clamp,
  easeOutCubic,
  lerp,
  seededFraction,
} from "../../shared/animationUtils";
import {
  DICE_BOARD,
  DICE_MAX_LIFT,
  DICE_SAFE_APOTHEM,
  DICE_TIMING,
  type DiceRollSequence,
  type DiceValue,
} from "../constants/diceConfig";

export interface Vec2 {
  x: number;
  y: number;
}

export interface DiceBounceArc {
  startMs: number;
  endMs: number;
  apexLift: number;
}

export interface DiceRollPlan {
  sequenceId: number;
  value: DiceValue;
  /** Board px relative to centre where the die is released. */
  start: Vec2;
  /** Board px relative to centre where the die comes to rest. */
  rest: Vec2;
  direction: Vec2;
  /** Total travel in board px. */
  distance: number;
  /** Lateral bulge of the throw path in board px. */
  curve: number;
  /** Final resting yaw around the vertical axis (radians). */
  yaw: number;
  launchLift: number;
  launchBoost: number;
  launchEndMs: number;
  launchPeakLift: number;
  bounces: DiceBounceArc[];
  contactTimes: number[];
  contactProgress: number[];
  preSlideFraction: number;
  lastContactMs: number;
  totalMs: number;
}

export interface RollPose {
  /** Board px relative to centre. */
  x: number;
  y: number;
  /** Clearance of the lowest corner above the board surface (world units). */
  lift: number;
}

/** True when a board-relative point lies inside the safe playfield hexagon. */
export function isInsideSafeHex(x: number, y: number, pad = 0): boolean {
  const limit = Math.max(1, DICE_SAFE_APOTHEM - pad);
  return (
    Math.abs(y) <= limit &&
    Math.sqrt(3) * Math.abs(x) + Math.abs(y) <= 2 * limit
  );
}

/** Clamp a board-relative point into the safe playfield hexagon. */
export function clampToSafeHex(x: number, y: number): Vec2 {
  const limit = DICE_SAFE_APOTHEM;
  const clampedY = clamp(y, -limit, limit);
  const xLimit = Math.max(
    0,
    (2 * limit - Math.abs(clampedY)) / Math.sqrt(3),
  );
  return { x: clamp(x, -xLimit, xLimit), y: clampedY };
}

function rayExitDistance(start: Vec2, direction: Vec2, pad: number): number {
  let lo = 0;
  let hi = 420;
  for (let i = 0; i < 26; i += 1) {
    const mid = (lo + hi) / 2;
    if (
      isInsideSafeHex(
        start.x + direction.x * mid,
        start.y + direction.y * mid,
        pad,
      )
    ) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function launchPeakLift(startLift: number, boost: number): number {
  const u = clamp((4 * boost - startLift) / (8 * boost), 0, 1);
  return startLift * (1 - u) + 4 * boost * u * (1 - u);
}

/**
 * Build the complete roll plan (positions, lifts, bounces, yaw) for an
 * authoritative roll sequence. Pure and deterministic for a given sequence.
 */
export function createRollPlan(
  sequence: Pick<DiceRollSequence, "id" | "value">,
): DiceRollPlan {
  const seed = sequence.id;
  const rnd = (salt: number) => seededFraction(seed, salt);
  const limit = DICE_SAFE_APOTHEM;

  // Throw origin: inside the lower band of the safe hexagon, varied in x/y.
  const startY = lerp(0.32, 0.9, rnd(1)) * limit;
  const startXLimit = Math.max(
    0,
    (2 * limit - Math.abs(startY)) / Math.sqrt(3),
  );
  const start: Vec2 = {
    x: lerp(-1, 1, rnd(2)) * startXLimit * 0.82,
    y: startY,
  };

  // Aim into the board (upward half-plane) with a varied direction and
  // distance, clipped to the safe hexagon along that ray.
  const travelSeed = rnd(3);
  let bestDirection: Vec2 = { x: 0, y: -1 };
  let bestDistance = 0;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const angle =
      -Math.PI / 2 + (rnd(30 + attempt * 7) * 2 - 1) * Math.PI * 0.45;
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const exit = rayExitDistance(start, direction, 3);
    const desired = lerp(
      DICE_BOARD.minTravelPx,
      DICE_BOARD.maxTravelPx,
      attempt === 0 ? travelSeed : rnd(60 + attempt * 5),
    );
    const distance = Math.min(desired, exit);
    if (distance > bestDistance) {
      bestDistance = distance;
      bestDirection = direction;
    }
    if (distance >= DICE_BOARD.minTravelPx) break;
  }
  const direction = bestDirection;
  const distance = Math.max(40, bestDistance);
  const rest: Vec2 = {
    x: start.x + direction.x * distance,
    y: start.y + direction.y * distance,
  };

  // Airborne launch arc: starts slightly above the board, rises then falls.
  const launchEndMs = lerp(370, 490, rnd(7));
  const launchLift = lerp(0.05, 0.085, rnd(8));
  const launchBoost = lerp(0.2, 0.26, rnd(9));

  // Decaying bounce train between first contact and the last contact.
  const bouncePick = rnd(10);
  const bounceCount = bouncePick < 0.28 ? 2 : bouncePick < 0.76 ? 3 : 4;
  const totalMs = DICE_TIMING.totalMs;
  const lastContactMs = clamp(
    lerp(1035, 1150, rnd(11)),
    launchEndMs + 360,
    DICE_TIMING.tumbleMs - 20,
  );
  const ratio = lerp(0.56, 0.68, rnd(12));
  const weights = Array.from({ length: bounceCount }, (_, i) => ratio ** i);
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const bounceSpan = lastContactMs - launchEndMs;
  const firstApex = lerp(0.075, 0.125, rnd(13));
  const decay = lerp(0.36, 0.5, rnd(14));
  const bounces: DiceBounceArc[] = [];
  let cursor = launchEndMs;
  for (let i = 0; i < bounceCount; i += 1) {
    const duration = (bounceSpan * weights[i]) / weightSum;
    const apexLift = Math.min(
      DICE_MAX_LIFT * 0.6,
      firstApex * decay ** i * lerp(0.85, 1.05, rnd(150 + i)),
    );
    bounces.push({ startMs: cursor, endMs: cursor + duration, apexLift });
    cursor += duration;
  }
  bounces[bounces.length - 1].endMs = lastContactMs;

  // Horizontal motion: constant speed in flight, friction loss at every
  // impact, then a final easing slide to the exact resting spot while the
  // die's orientation settles. Cumulative progress at each contact time.
  const friction = lerp(0.68, 0.84, rnd(21));
  const preSlideFraction = lerp(0.9, 0.95, rnd(22));
  const contactTimes: number[] = [0, launchEndMs];
  const segmentDurations: number[] = [launchEndMs];
  const segmentSpeeds: number[] = [1];
  let speed = 1;
  for (const bounce of bounces) {
    contactTimes.push(bounce.endMs);
    segmentDurations.push(bounce.endMs - bounce.startMs);
    speed *= friction;
    segmentSpeeds.push(speed);
  }
  const weighted = segmentDurations.map(
    (duration, index) => duration * segmentSpeeds[index],
  );
  const totalWeight = weighted.reduce((sum, value) => sum + value, 0);
  const contactProgress: number[] = [0];
  let cumulative = 0;
  for (const weight of weighted) {
    cumulative += weight;
    contactProgress.push(preSlideFraction * (cumulative / totalWeight));
  }

  const yaw = (rnd(6) * 2 - 1) * DICE_BOARD.restingYawMax;
  const curve = (rnd(5) * 2 - 1) * Math.min(34, distance * 0.16);

  return {
    sequenceId: seed,
    value: sequence.value,
    start,
    rest,
    direction,
    distance,
    curve,
    yaw,
    launchLift,
    launchBoost,
    launchEndMs,
    launchPeakLift: launchPeakLift(launchLift, launchBoost),
    bounces,
    contactTimes,
    contactProgress,
    preSlideFraction,
    lastContactMs,
    totalMs,
  };
}

function liftAt(plan: DiceRollPlan, t: number): number {
  if (t <= 0) return clamp(plan.launchLift, 0, DICE_MAX_LIFT);
  if (t < plan.launchEndMs) {
    const u = clamp(t / plan.launchEndMs, 0, 1);
    const lift =
      plan.launchLift * (1 - u) + 4 * plan.launchBoost * u * (1 - u);
    return clamp(lift, 0, DICE_MAX_LIFT);
  }
  for (const bounce of plan.bounces) {
    if (t >= bounce.startMs && t < bounce.endMs) {
      const u = (t - bounce.startMs) / Math.max(1, bounce.endMs - bounce.startMs);
      return clamp(4 * bounce.apexLift * u * (1 - u), 0, DICE_MAX_LIFT);
    }
  }
  return 0;
}

function progressAt(plan: DiceRollPlan, t: number): number {
  if (t <= 0) return 0;
  if (t >= plan.totalMs) return 1;
  if (t >= plan.lastContactMs) {
    const slide =
      (t - plan.lastContactMs) /
      Math.max(1, plan.totalMs - plan.lastContactMs);
    return (
      plan.preSlideFraction +
      (1 - plan.preSlideFraction) * easeOutCubic(slide)
    );
  }
  let segment = plan.contactTimes.length - 2;
  for (let i = 0; i < plan.contactTimes.length - 1; i += 1) {
    if (t < plan.contactTimes[i + 1]) {
      segment = i;
      break;
    }
  }
  const startT = plan.contactTimes[segment];
  const endT = plan.contactTimes[segment + 1];
  const local = endT > startT ? (t - startT) / (endT - startT) : 1;
  return lerp(
    plan.contactProgress[segment],
    plan.contactProgress[segment + 1],
    local,
  );
}

/**
 * Evaluate the die's board-space anchor and lift at `elapsedMs`.
 * The anchor is always clamped inside the safe playfield hexagon.
 */
export function evaluateRollPose(
  plan: DiceRollPlan,
  elapsedMs: number,
): RollPose {
  const t = clamp(elapsedMs, 0, plan.totalMs);
  const lift = liftAt(plan, t);
  const progress = progressAt(plan, t);
  const along = plan.distance * progress;
  const lateral = plan.curve * Math.sin(Math.PI * progress);
  const x =
    plan.start.x + plan.direction.x * along - plan.direction.y * lateral;
  const y =
    plan.start.y + plan.direction.y * along + plan.direction.x * lateral;
  const anchor = clampToSafeHex(x, y);
  return { x: anchor.x, y: anchor.y, lift };
}
