/* Frame-driven rotation and support-height helpers for the 3D die.
 *
 * The motion is deterministic: seeded angular velocities give each roll a
 * different tumble while the final orientation is always the exact quaternion
 * for the authoritative face plus a seeded yaw. */

import { Quaternion, Vector3 } from "three";
import {
  clamp,
  easeInOutCubic,
  seededFraction,
} from "../../shared/animationUtils";
import { DICE_TIMING, type DiceRollSequence } from "../constants/diceConfig";

const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const LOCAL_AXES = [
  new Vector3(1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, 0, 1),
] as const;
const SUPPORT_SCRATCH = new Vector3();

export interface TumbleScratch {
  q: Quaternion;
  spin: Quaternion;
  tmp: Quaternion;
  settleStart: Quaternion;
}

export function createTumbleScratch(): TumbleScratch {
  return {
    q: new Quaternion(),
    spin: new Quaternion(),
    tmp: new Quaternion(),
    settleStart: new Quaternion(),
  };
}

/**
 * Deterministic tumbling: variable angular velocity around X/Y/Z that
 * decelerates, followed by a quaternion slerp onto the exact target face.
 */
export function computeTumbleQuaternion(
  elapsedMs: number,
  from: Quaternion,
  sequence: DiceRollSequence,
  target: Quaternion,
  out: Quaternion,
  scratch: TumbleScratch,
): Quaternion {
  const tumbleProgress = clamp(elapsedMs / DICE_TIMING.tumbleMs, 0, 1);
  // Gentle deceleration: the die keeps visibly tumbling through its bounces
  // instead of freezing mid-air, then the final slerp aligns the target face.
  const eased = 1 - Math.pow(1 - tumbleProgress, 1.8);

  const seed = sequence.id;
  const turnsX = 2.1 + seededFraction(seed, 11 + sequence.value * 7) * 1.5;
  const turnsY = 2.4 + seededFraction(seed, 29 + sequence.value * 11) * 1.7;
  const turnsZ = 1.7 + seededFraction(seed, 47 + sequence.value * 13) * 1.3;
  const signX = seededFraction(seed, 61) > 0.5 ? 1 : -1;
  const signY = seededFraction(seed, 71) > 0.5 ? 1 : -1;
  const signZ = seededFraction(seed, 83) > 0.5 ? 1 : -1;

  scratch.tmp.setFromAxisAngle(X_AXIS, signX * turnsX * Math.PI * 2 * eased);
  scratch.spin.copy(scratch.tmp);
  scratch.tmp.setFromAxisAngle(Y_AXIS, signY * turnsY * Math.PI * 2 * eased);
  scratch.spin.multiply(scratch.tmp);
  scratch.tmp.setFromAxisAngle(Z_AXIS, signZ * turnsZ * Math.PI * 2 * eased);
  scratch.spin.multiply(scratch.tmp);
  scratch.q.copy(scratch.spin).multiply(from);

  if (elapsedMs <= DICE_TIMING.tumbleMs) {
    out.copy(scratch.q);
    return out;
  }

  const settleProgress = clamp(
    (elapsedMs - DICE_TIMING.tumbleMs) / DICE_TIMING.settleMs,
    0,
    1,
  );
  if (settleProgress >= 1) {
    out.copy(target);
    return out;
  }
  scratch.settleStart.copy(scratch.q);
  out.copy(scratch.settleStart).slerp(target, easeInOutCubic(settleProgress));
  return out;
}

/**
 * Distance from a cube's centre down to its lowest point for an orientation.
 * Keeping the centre at `lift + supportHeight` lets a tumbling cube rest on
 * its lowest corner/edge without ever clipping through the board.
 */
export function getCubeSupportHeight(orientation: Quaternion, edge: number): number {
  let halfExtent = 0;
  for (const axis of LOCAL_AXES) {
    SUPPORT_SCRATCH.copy(axis).applyQuaternion(orientation);
    halfExtent += Math.abs(SUPPORT_SCRATCH.y);
  }
  return (edge / 2) * halfExtent;
}
