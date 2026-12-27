/* Deterministic dice orientation math built on Three.js quaternions.
 *
 * Local face convention (right-handed, standard Western die):
 *   1 -> +Y, 6 -> -Y, 2 -> +Z, 5 -> -Z, 3 -> +X, 4 -> -X
 * Opposite faces always sum to 7 (1-6, 2-5, 3-4) and faces 1, 2, 3 meet at a
 * vertex in standard counter-clockwise order. */

import { Quaternion, Vector3 } from "three";
import {
  DICE_MAX_VALUE,
  DICE_MIN_VALUE,
  type DiceValue,
} from "../constants/diceConfig";

export const DICE_UP_AXIS = new Vector3(0, 1, 0);

export const DICE_FACE_NORMALS: Readonly<Record<DiceValue, Readonly<Vector3>>> = {
  1: new Vector3(0, 1, 0),
  2: new Vector3(0, 0, 1),
  3: new Vector3(1, 0, 0),
  4: new Vector3(-1, 0, 0),
  5: new Vector3(0, 0, -1),
  6: new Vector3(0, -1, 0),
};

export const DICE_OPPOSITE_FACES: Readonly<Record<DiceValue, DiceValue>> = {
  1: 6,
  6: 1,
  2: 5,
  5: 2,
  3: 4,
  4: 3,
};

const DICE_VALUES: readonly DiceValue[] = [1, 2, 3, 4, 5, 6];

export function isValidDiceValue(value: unknown): value is DiceValue {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= DICE_MIN_VALUE &&
    value <= DICE_MAX_VALUE
  );
}

export function getFaceNormal(value: DiceValue): Vector3 {
  const normal = DICE_FACE_NORMALS[value];
  if (!normal) throw new RangeError(`Invalid dice face: ${String(value)}`);
  return normal.clone();
}

/**
 * Canonical quaternion that puts the requested face normal on the world +Y
 * axis. It is a pure function of the face value, so the final orientation is
 * fully deterministic (no random Euler angles).
 */
export function getOrientationForFace(value: DiceValue): Quaternion {
  const normal = DICE_FACE_NORMALS[value];
  if (!normal) throw new RangeError(`Invalid dice face: ${String(value)}`);
  return new Quaternion().setFromUnitVectors(normal, DICE_UP_AXIS);
}

/** Same as getOrientationForFace but accepts an untrusted number. */
export function getFinalOrientation(value: number): Quaternion {
  if (!isValidDiceValue(value)) {
    throw new RangeError(`Invalid dice value: ${String(value)}`);
  }
  return getOrientationForFace(value);
}

/** Which local face is pointing up for a given orientation? */
export function getTopFaceForOrientation(orientation: Quaternion): DiceValue {
  let topFace: DiceValue = 1;
  let bestDot = -Infinity;
  for (const value of DICE_VALUES) {
    const rotatedNormal = DICE_FACE_NORMALS[value].clone().applyQuaternion(orientation);
    const dot = rotatedNormal.dot(DICE_UP_AXIS);
    if (dot > bestDot) {
      bestDot = dot;
      topFace = value;
    }
  }
  return topFace;
}

/**
 * Exact resting orientation: the requested face points straight up and the
 * whole die is yawed around the world vertical axis. A yaw keeps the face
 * normal on +Y (so the top face is unchanged) while giving every roll a
 * slightly rotated, non-screen-aligned resting pose.
 */
export function getRestingOrientation(value: DiceValue, yaw = 0): Quaternion {
  const base = getOrientationForFace(value);
  if (!yaw) return base;
  return new Quaternion().setFromAxisAngle(DICE_UP_AXIS, yaw).multiply(base);
}

/** Smooth shortest-arc interpolation from a current orientation to a target. */
export function slerpOrientation(
  from: Quaternion,
  to: Quaternion,
  progress: number,
): Quaternion {
  const t = Math.min(1, Math.max(0, progress));
  return from.clone().slerp(to, t);
}
