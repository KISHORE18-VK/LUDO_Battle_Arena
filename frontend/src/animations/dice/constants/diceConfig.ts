/* Dice-specific geometry, pip layout, timing and board-space constants.
 * Nothing here decides a dice result: values always come from authoritative
 * game state / backend events. */

import {
  BOARD_CENTER,
  BOARD_SIZE,
  OUTER_HEX_APOTHEM,
  OUTER_HEX_RADIUS,
} from "@/features/game/board/boardGeometry";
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
 * Lifecycle timeline shared by the state machine and the motion evaluator:
 *  - ROLLING          : launch + airborne throw + first tumble
 *  - BOUNCING         : decaying contact bounces across the board
 *  - SETTLING         : final slide + slerp onto the exact authoritative face
 *  - RESULT_DISPLAYED : held briefly on the settled face so players can read it
 *  - FADING_OUT       : smooth fade + slight scale reduction
 *  - HIDDEN           : removed from the board; only the panel result remains
 * The roll itself is 1450 ms (inside the 1.2 s - 1.8 s target); the temporary
 * overlay is removed after a 450 ms hold and a 280 ms fade.
 */
export const DICE_TIMING = {
  rollMs: 850,
  bounceMs: 330,
  settleMs: 270,
  totalMs: 1450,
  /** Tumble rotation decelerates until this point, then slerps to target. */
  tumbleMs: 1180,
  /** How long the settled result stays visible before fading out. */
  resultHoldMs: 450,
  /** Duration of the fade-out/scale-down before the overlay is removed. */
  fadeOutMs: 280,
} as const;

export const DICE_GEOMETRY = {
  /** World-space edge length. The camera is calibrated relative to the board. */
  size: 0.26,
  radius: 0.04,
  smoothness: 4,
  bevelSegments: 4,
  creaseAngle: 0.35,
  pipRadius: 0.0185,
  pipHeight: 0.006,
  pipOffset: 0.062,
} as const;

/** Highest clearance of the die's lowest corner above the board (world units). */
export const DICE_MAX_LIFT = 0.31;

/**
 * Board-aligned perspective camera. Board coordinates (600x600 SVG viewBox)
 * are mapped onto the y = 0 plane through an exact homography, so the die's
 * contact point sits on the matching board pixel while the cube itself keeps
 * real 3D perspective, foreshortening and depth.
 */
export const DICE_CAMERA = {
  fov: 40,
  position: [0, 3.0, 1.0] as const,
  target: [0, 0, 0.05] as const,
  near: 0.1,
  far: 20,
} as const;

/**
 * Safe board-space playfield derived from the actual hexagonal board outline.
 * The uniform inset keeps the full projected silhouette (including lift,
 * tumbling corners and perspective shift) inside the outer hexagon.
 */
export const DICE_BOARD = {
  size: BOARD_SIZE,
  centerX: BOARD_CENTER.x,
  centerY: BOARD_CENTER.y,
  hexRadius: OUTER_HEX_RADIUS,
  hexApothem: OUTER_HEX_APOTHEM,
  /** Inset from every hexagon edge in board SVG px. */
  safeInset: 140,
  /** Maximum final yaw so the resting die never looks screen-aligned. */
  restingYawMax: (26 * Math.PI) / 180,
  minTravelPx: 110,
  maxTravelPx: 222,
} as const;

/** Apothem of the safe playfield hexagon (board SVG px). */
export const DICE_SAFE_APOTHEM = DICE_BOARD.hexApothem - DICE_BOARD.safeInset;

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

/** Deterministic resting yaw for a die shown from state without a sequence. */
export function getDiceStaticYaw(value: DiceValue): number {
  return (seededFraction(value, 401) * 2 - 1) * DICE_BOARD.restingYawMax;
}

/** Deterministic resting spot (board px relative to centre) for static rolls. */
export function getDiceStaticAnchor(value: DiceValue): { x: number; y: number } {
  const limit = DICE_SAFE_APOTHEM;
  const y = (seededFraction(value, 409) * 2 - 1) * limit * 0.55;
  const xLimit = (2 * limit - Math.abs(y)) / Math.sqrt(3);
  const x = (seededFraction(value, 419) * 2 - 1) * xLimit * 0.45;
  return { x, y };
}
