/* Board-SVG <-> 3D ground transforms for character miniatures.
 *
 * Uses the same camera and inverse-homography mapping as the 3D dice layer so
 * a miniature standing on the y = 0 plane projects back onto the exact board
 * cell centre computed by the SVG board layout. */

import { PerspectiveCamera } from "three";
import {
  createBoardProjection,
  type BoardProjection,
} from "@/animations/dice/utils/boardProjection";
import { COIN_CAMERA, COIN_LAYOUT } from "../constants/coinAnimationConfig";

export interface CoinGroundPoint {
  x: number;
  z: number;
}

export interface CoinBoardAnchor {
  /** Board SVG pixel X (0..600). */
  x: number;
  /** Board SVG pixel Y (0..600). */
  y: number;
}

/** Camera configured exactly like the character overlay R3F canvas camera. */
export function createCoinCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(
    COIN_CAMERA.fov,
    1,
    COIN_CAMERA.near,
    COIN_CAMERA.far,
  );
  camera.position.set(
    COIN_CAMERA.position[0],
    COIN_CAMERA.position[1],
    COIN_CAMERA.position[2],
  );
  camera.up.set(0, 1, 0);
  camera.lookAt(
    COIN_CAMERA.target[0],
    COIN_CAMERA.target[1],
    COIN_CAMERA.target[2],
  );
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

export function createCoinBoardProjection(): BoardProjection {
  return createBoardProjection(createCoinCamera());
}

/** Board SVG pixel -> world ground point (y = 0). */
export function coinBoardToGround(
  x: number,
  y: number,
  projection: BoardProjection = createCoinBoardProjection(),
): CoinGroundPoint {
  const ground = projection.boardToGround(x, y);
  return { x: ground.x, z: ground.z };
}

/** Uniform actor scale for a GLB normalized to height 1.0. */
export function coinModelScale(worldHeight: number = COIN_LAYOUT.worldHeight): number {
  return worldHeight;
}

/** Interpolate two ground points (world X/Z) without leaving the y = 0 plane. */
export function lerpGround(
  from: CoinGroundPoint,
  to: CoinGroundPoint,
  t: number,
): CoinGroundPoint {
  return {
    x: from.x + (to.x - from.x) * t,
    z: from.z + (to.z - from.z) * t,
  };
}
