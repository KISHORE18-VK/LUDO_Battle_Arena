/* Exact mapping between the board's SVG coordinate space and the 3D ground
 * plane (world y = 0) for the dice overlay camera.
 *
 * The camera's view-projection matrix maps the ground plane onto NDC through
 * a 3x3 homography. Inverting that homography gives, for any board pixel, the
 * world-space ground point the camera projects back onto that exact pixel. The
 * die's motion is authored in board pixels, so it always travels in the same
 * coordinate space as the visible board regardless of viewport size. */

import { Matrix3, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { DICE_BOARD, DICE_CAMERA } from "../constants/diceConfig";

export interface BoardGroundPoint {
  x: number;
  z: number;
}

export interface BoardPoint {
  x: number;
  y: number;
  ndcZ: number;
}

export interface BoardProjection {
  camera: PerspectiveCamera;
  /** Board SVG px (0..600) -> world ground point (y = 0). */
  boardToGround: (bx: number, by: number) => BoardGroundPoint;
}

/** Camera configured exactly like the R3F canvas camera. */
export function createDiceCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(
    DICE_CAMERA.fov,
    1,
    DICE_CAMERA.near,
    DICE_CAMERA.far,
  );
  camera.position.set(
    DICE_CAMERA.position[0],
    DICE_CAMERA.position[1],
    DICE_CAMERA.position[2],
  );
  camera.up.set(0, 1, 0);
  camera.lookAt(
    DICE_CAMERA.target[0],
    DICE_CAMERA.target[1],
    DICE_CAMERA.target[2],
  );
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

export function createBoardProjection(
  camera: PerspectiveCamera = createDiceCamera(),
): BoardProjection {
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const viewProjection = new Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  const e = viewProjection.elements;
  // Ground points (X, 0, Z, 1) project to:
  //   clip.x = e[0]X + e[8]Z + e[12]
  //   clip.y = e[1]X + e[9]Z + e[13]
  //   clip.w = e[3]X + e[11]Z + e[15]
  const homography = new Matrix3().set(
    e[0], e[8], e[12],
    e[1], e[9], e[13],
    e[3], e[11], e[15],
  );
  const inverse = homography.clone().invert();
  const scratch = new Vector3();

  const boardToGround = (bx: number, by: number): BoardGroundPoint => {
    const ndcX = (bx / DICE_BOARD.size) * 2 - 1;
    const ndcY = 1 - (by / DICE_BOARD.size) * 2;
    scratch.set(ndcX, ndcY, 1).applyMatrix3(inverse);
    return { x: scratch.x / scratch.z, z: scratch.y / scratch.z };
  };

  return { camera, boardToGround };
}

/** Project any world-space point back to board SVG pixels (0..600). */
export function projectPointToBoard(
  point: Vector3,
  camera: PerspectiveCamera,
): BoardPoint {
  const projected = point.clone().project(camera);
  return {
    x: (projected.x + 1) * 0.5 * DICE_BOARD.size,
    y: (1 - projected.y) * 0.5 * DICE_BOARD.size,
    ndcZ: projected.z,
  };
}

/** Signed distance (board SVG px) from a point to the outer board hexagon. */
export function distanceInsideBoardHex(bx: number, by: number): number {
  const dx = bx - DICE_BOARD.centerX;
  const dy = by - DICE_BOARD.centerY;
  const flat = DICE_BOARD.hexApothem - Math.abs(dy);
  const slanted =
    (Math.sqrt(3) * DICE_BOARD.hexRadius -
      Math.sqrt(3) * Math.abs(dx) -
      Math.abs(dy)) /
    2;
  return Math.min(flat, slanted);
}
