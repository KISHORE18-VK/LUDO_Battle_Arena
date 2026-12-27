/* Shared animation lifecycle vocabulary and rendering defaults. Kept generic
 * so future game animations can reuse the same phase model. */

export const ANIMATION_PHASES = [
  "IDLE",
  "ROLLING",
  "BOUNCING",
  "SETTLING",
  "RESULT_DISPLAYED",
  "FADING_OUT",
  "HIDDEN",
  "ERROR",
] as const;

export type AnimationPhase = (typeof ANIMATION_PHASES)[number];

/** Phases where the animation is still moving and gameplay actions are locked. */
export const ACTIVE_ANIMATION_PHASES: readonly AnimationPhase[] = [
  "ROLLING",
  "BOUNCING",
  "SETTLING",
];

/** Phases where the temporary on-board animation overlay is visible. */
export const VISIBLE_ANIMATION_PHASES: readonly AnimationPhase[] = [
  "ROLLING",
  "BOUNCING",
  "SETTLING",
  "RESULT_DISPLAYED",
  "FADING_OUT",
];

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Cap device pixel ratio so the 3D scene stays sharp without over-rendering. */
export const MAX_DEVICE_PIXEL_RATIO = 1.75;
export const LOW_END_DEVICE_PIXEL_RATIO = 1;
