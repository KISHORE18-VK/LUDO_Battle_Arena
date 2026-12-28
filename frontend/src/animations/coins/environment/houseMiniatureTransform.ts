/* Pure runtime transform for a house miniature.
 *
 * Converts a validated placement (board SVG px) into world-space position,
 * camera-facing yaw, and world-space dimensions. Dimensions are derived from
 * the placement footprint so the model always fits between the four coins, and
 * the height is solved against the real camera projection so its silhouette
 * never rises above the validated safe budget. */

import { Vector3 } from "three";
import { projectPointToBoard, type BoardProjection } from "@/animations/dice/utils/boardProjection";
import type { BoardPolygon } from "@/features/game/board/boardGeometry";
import {
  calculateHouseMiniaturePlacement,
  type HouseMiniaturePlacement,
} from "../utils/houseMiniaturePlacement";
import type { HouseMiniatureConfig } from "./houseMiniatureTypes";

/** Full width / depth as fractions of the circular footprint radius. */
export const MINIATURE_WIDTH_FACTOR = 1.7;
export const MINIATURE_DEPTH_FACTOR = 1.52;
/** Fraction of the validated screen-space height budget we actually use. */
export const MINIATURE_RISE_FACTOR = 0.82;
export const MINIATURE_MAX_RISE_PX = 46;

export interface HouseMiniatureTransform {
  readonly position: readonly [number, number, number];
  readonly ground: { readonly x: number; readonly z: number };
  /** Camera-facing yaw around +Y (local +Z points at the gameplay camera). */
  readonly yaw: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** World length of one board SVG pixel at this house centre. */
  readonly unit: number;
  /** Screen-space rise (board px) the resolved height produces. */
  readonly risePx: number;
}

function projectScreenY(camera: BoardProjection["camera"], x: number, y: number, z: number): number {
  return projectPointToBoard(new Vector3(x, y, z), camera).y;
}

/**
 * Resolve world placement for one house miniature.
 * Throws when the placement or resolved dimensions are not finite/positive.
 */
export function calculateHouseMiniatureTransform(
  placement: HouseMiniaturePlacement,
  config: HouseMiniatureConfig,
  projection: BoardProjection,
): HouseMiniatureTransform {
  const { center, maxFootprintRadius, maxSafeHeightPx } = placement;
  if (
    !Number.isFinite(maxFootprintRadius) ||
    maxFootprintRadius <= 0 ||
    !Number.isFinite(center.x) ||
    !Number.isFinite(center.y)
  ) {
    throw new Error("Cannot transform a miniature without a valid placement");
  }

  const ground = projection.boardToGround(center.x, center.y);
  const onePixel = projection.boardToGround(center.x + 1, center.y);
  const unit = Math.hypot(onePixel.x - ground.x, onePixel.z - ground.z);
  if (!Number.isFinite(unit) || unit <= 0) {
    throw new Error("Board projection produced a degenerate world scale");
  }

  const footprintScale = config.footprintScale ?? 1;
  const depthScale = config.depthScale ?? 1;
  const heightScale = config.heightScale ?? 1;
  const width = maxFootprintRadius * unit * MINIATURE_WIDTH_FACTOR * footprintScale;
  const depth = maxFootprintRadius * unit * MINIATURE_DEPTH_FACTOR * depthScale;

  const camera = projection.camera;
  const baselineY = projectScreenY(camera, ground.x, 0, ground.z);
  const targetRisePx = Math.max(
    4,
    Math.min(MINIATURE_MAX_RISE_PX, maxSafeHeightPx * MINIATURE_RISE_FACTOR) * heightScale,
  );
  const riseAt = (worldY: number) => baselineY - projectScreenY(camera, ground.x, worldY, ground.z);

  let low = 0;
  let high = 0.05;
  let guard = 0;
  while (riseAt(high) < targetRisePx && guard < 40) {
    high *= 1.8;
    guard += 1;
  }
  for (let iteration = 0; iteration < 28; iteration += 1) {
    const middle = (low + high) * 0.5;
    if (riseAt(middle) < targetRisePx) low = middle;
    else high = middle;
  }
  // Perspective foreshortening near the camera would otherwise demand absurd
  // world heights on the lower houses. Cap the aspect so every diorama keeps
  // balanced architectural proportions while still respecting the screen-space
  // budget solved above.
  const budgetHeight = (low + high) * 0.5;
  const height = Math.min(budgetHeight, Math.max(width, depth) * 1.25 * heightScale);
  if (![width, depth, height].every((value) => Number.isFinite(value) && value > 0)) {
    throw new Error("Resolved miniature dimensions are invalid");
  }

  const cameraFacingX = camera.position.x - ground.x;
  const cameraFacingZ = camera.position.z - ground.z;
  const yaw = Math.atan2(cameraFacingX, cameraFacingZ) + (config.yawOffset ?? 0);

  return {
    position: [ground.x, 0, ground.z],
    ground: { x: ground.x, z: ground.z },
    yaw,
    width,
    depth,
    height,
    unit,
    risePx: riseAt(height),
  };
}

export interface ResolvedHouseMiniature {
  readonly houseId: HouseMiniatureConfig["houseId"];
  readonly placement: HouseMiniaturePlacement;
  readonly config: HouseMiniatureConfig;
  readonly transform: HouseMiniatureTransform;
}

/** Resolve one miniature for a real board polygon, config and projection. */
export function resolveHouseMiniature(
  polygon: BoardPolygon,
  config: HouseMiniatureConfig,
  projection: BoardProjection,
  coinRadius: number,
): ResolvedHouseMiniature {
  const placement = calculateHouseMiniaturePlacement(polygon, { coinRadius });
  const transform = calculateHouseMiniatureTransform(placement, config, projection);
  return { houseId: config.houseId, placement, config, transform };
}
