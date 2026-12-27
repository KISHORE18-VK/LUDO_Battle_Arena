/* Dice-specific geometry, pip layout, timing and deterministic motion values.
 * Nothing here decides a dice result: values always come from authoritative
 * game state / backend events. */

import { seededFraction } from "../../shared/animationUtils";

export type DiceValue = 1 | 2 | 3 | 4 | 5 | 6;
export type PipPosition = readonly [x: number, y: number];

export interface DiceRollSequence {
  /** Monotonic animation id used to guard against stale timers / frames. */
  readonly id: number;
  /** Authoritative result this sequence settles on. */
  readonly value: DiceValue;
  /** Authoritative roll identity (match + roll counter). */
  readonly rollKey: string | null;
  /** performance.now() timestamp when the sequence started. */
  readonly startedAt: number;
  /** false = reduced-motion / instant settle (no tumbling). */
  readonly animate: boolean;
}

export const DICE_MIN_VALUE = 1;
export const DICE_MAX_VALUE = 6;
export const DICE_REST_FACE: DiceValue = 1;

/**
 * Timeline tuning:
 *  - ROLLING  : launch jump (apex at 200 ms) + main tumbling
 *  - BOUNCING : three progressively smaller contact bounces
 *  - SETTLING : quaternion settle onto the exact authoritative face
 * Total: 1450 ms (inside the 1.2 s - 1.8 s target).
 */
export const DICE_TIMING = {
  rollMs: 850,
  bounceMs: 330,
  settleMs: 270,
  totalMs: 1450,
  /** Tumble rotation decelerates until this point, then slerps to target. */
  tumbleMs: 1180,
} as const;

export const DICE_GEOMETRY = {
  size: 1,
  radius: 0.11,
  smoothness: 4,
  bevelSegments: 4,
  creaseAngle: 0.35,
  pipRadius: 0.068,
  pipHeight: 0.03,
  pipOffset: 0.27,
} as const;

export const DICE_GROUND_Y = -DICE_GEOMETRY.size / 2;

/** Vertical centre offsets from the resting plane. First apex = 200 ms. */
export const DICE_BOUNCE_SEGMENTS = [
  { startMs: 0, endMs: 400, height: 1.12 },
  { startMs: 400, endMs: 700, height: 0.36 },
  { startMs: 700, endMs: 940, height: 0.15 },
  { startMs: 940, endMs: 1120, height: 0.055 },
] as const;

export const DICE_CAMERA = {
  fov: 34,
  position: [0, 2.35, 4.5] as const,
  target: [0, 0.35, 0] as const,
} as const;

const EDGE = DICE_GEOMETRY.pipOffset;

/** Standard pip faces: 1 opposite 6, 2 opposite 5, 3 opposite 4. */
export const DICE_PIPS: Readonly<Record<DiceValue, readonly PipPosition[]>> = {
  1: [[0, 0]],
  2: [
    [-EDGE, -EDGE],
    [EDGE, EDGE],
  ],
  3: [
    [-EDGE, -EDGE],
    [0, 0],
    [EDGE, EDGE],
  ],
  4: [
    [-EDGE, -EDGE],
    [EDGE, -EDGE],
    [-EDGE, EDGE],
    [EDGE, EDGE],
  ],
  5: [
    [-EDGE, -EDGE],
    [EDGE, -EDGE],
    [0, 0],
    [-EDGE, EDGE],
    [EDGE, EDGE],
  ],
  6: [
    [-EDGE, -EDGE],
    [-EDGE, 0],
    [-EDGE, EDGE],
    [EDGE, -EDGE],
    [EDGE, 0],
    [EDGE, EDGE],
  ],
};

/** Small deterministic resting drift so rolls do not all end identically. */
export function getDiceRestOffset(sequence: Pick<DiceRollSequence, "id">): { x: number; z: number } {
  return {
    x: (seededFraction(sequence.id, 101) - 0.5) * 0.34,
    z: (seededFraction(sequence.id, 211) - 0.5) * 0.22,
  };
}
