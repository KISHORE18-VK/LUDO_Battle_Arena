/* Shared 3D character coin constants.
 *
 * The board overlay reuses the exact board-aligned perspective camera of the
 * 3D dice overlay so both layers share one board -> ground homography. Every
 * character GLB is authored +Y up, facing +Z, feet/base centre at the origin
 * and normalized to height 1.0; `worldHeight` converts that unit height into
 * board world units so miniatures sit on their exact cell centre. */

import { BOARD_SIZE } from "@/features/game/board/boardGeometry";

export const COIN_CAMERA = {
  fov: 40,
  // Kept at ~18° from vertical. Steeper tilts (tested 30°, 42°, 49°) bring the
  // Valkyrie house diorama within 18px of a coin anchor and fail
  // houseMiniatures.test.ts. Raising the tilt needs the diorama re-laid out first.
  position: [0, 3.0, 1.0] as const,
  target: [0, 0, 0.05] as const,
  near: 0.1,
  far: 20,
} as const;

/**
 * Actor layout. Geometry sizes are actor-local (the model is 1.0 unit tall);
 * the actor group is uniformly scaled by `worldHeight` so everything keeps
 * one consistent board scale across all 24 miniatures.
 */
export const COIN_LAYOUT = {
  boardSize: BOARD_SIZE,
  /** World height of a normalized (height 1.0) character miniature. */
  worldHeight: 0.16,
  /** Radial ground-contact shadow diameter in model units. */
  contactShadowSize: 2.15,
  /** Selection / movable ring around the pedestal (model units). */
  selectionRingInner: 0.47,
  selectionRingOuter: 0.565,
  /** Finished ring around the pedestal (model units). */
  finishedRingInner: 0.585,
  finishedRingOuter: 0.65,
  /** Small model-unit lift of ground decals to avoid z-fighting. */
  groundDecalY: 0.004,
  /** Shadow map resolution for the character key light. */
  shadowMapSize: 2048,
  /** Bevelled pedestal plinth under each character GLB (model units). */
  pedestalRadius: 0.415,
  pedestalHeight: 0.062,
  /** Smooth selected-token hover/scale targets (model units). */
  selectionLift: 0.055,
  selectionScaleBoost: 0.06,
  /** Additive underglow diameter as a multiple of the pedestal diameter. */
  underglowScale: 1.55,
} as const;

/**
 * Per-cell movement timeline. A move with N authoritative steps takes N hops
 * of `stepMs` (each hop starts and lands on a cell centre) followed by one
 * landing settle of `settleMs`. Lift/squash values are in model units.
 */
export const COIN_MOVEMENT = {
  stepMs: 180,
  settleMs: 250,
  /** Arc height of each per-cell hop. */
  hopHeight: 0.26,
  /** Small rebound after the final landing. */
  settleBounceHeight: 0.05,
  /** Landing squash depth (fraction of model height). */
  settleSquash: 0.075,
  /** Subtle airborne vertical stretch. */
  airborneStretch: 0.035,
} as const;
