/* Maps the real house polygon and its four coin anchors into the local
 * ground plane of the central miniature group, and provides exact local ->
 * board screen projection so biome props can be kept clear of coins. */

import { Vector3 } from "three";
import { projectPointToBoard, type BoardProjection } from "@/animations/dice/utils/boardProjection";
import type { BoardPolygon, Point } from "@/features/game/board/boardGeometry";
import type { HouseMiniaturePlacement } from "../utils/houseMiniaturePlacement";
import type { HouseMiniatureTransform } from "./houseMiniatureTransform";
import type {
  HouseBiomeLayout,
  MiniatureLocalCoin,
  MiniatureLocalPoint,
} from "./houseMiniatureTypes";

/** How far the opaque themed terrain is inset from the SVG sector border. */
export const BIOME_GROUND_INSET_PX = 1.4;

export function createHouseBiomeLayout(
  polygon: BoardPolygon,
  placement: HouseMiniaturePlacement,
  transform: HouseMiniatureTransform,
  projection: BoardProjection,
  coinRadius: number,
): HouseBiomeLayout {
  const cos = Math.cos(transform.yaw);
  const sin = Math.sin(transform.yaw);

  const boardToLocal = (bx: number, by: number): MiniatureLocalPoint => {
    const ground = projection.boardToGround(bx, by);
    const dx = ground.x - transform.ground.x;
    const dz = ground.z - transform.ground.z;
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
  };

  const projectLocal = (lx: number, ly: number, lz: number) => {
    const worldX = transform.position[0] + lx * cos + lz * sin;
    const worldZ = transform.position[2] - lx * sin + lz * cos;
    const projected = projectPointToBoard(new Vector3(worldX, ly, worldZ), projection.camera);
    return { x: projected.x, y: projected.y };
  };

  const insetScale = Math.max(
    0.9,
    1 - BIOME_GROUND_INSET_PX / Math.max(placement.polygonClearance, 1),
  );
  const insetBoardPoint = (point: Point): Point => ({
    x: placement.center.x + (point.x - placement.center.x) * insetScale,
    y: placement.center.y + (point.y - placement.center.y) * insetScale,
  });

  const polygonLocal = polygon.map((point) => boardToLocal(point.x, point.y));
  const groundPolygon = polygon.map((point) => {
    const inset = insetBoardPoint(point);
    return boardToLocal(inset.x, inset.y);
  });

  const coins: MiniatureLocalCoin[] = placement.coinAnchors.map((anchor) => {
    const local = boardToLocal(anchor.x, anchor.y);
    const g0 = projection.boardToGround(anchor.x, anchor.y);
    const gx = projection.boardToGround(anchor.x + 1, anchor.y);
    const gy = projection.boardToGround(anchor.x, anchor.y + 1);
    // Conservative local ground scale (board px -> world units) at the coin.
    const scale = Math.max(
      Math.hypot(gx.x - g0.x, gx.z - g0.z),
      Math.hypot(gy.x - g0.x, gy.z - g0.z),
    );
    return {
      x: local.x,
      z: local.z,
      radius: coinRadius * scale,
      boardX: anchor.x,
      boardY: anchor.y,
    };
  });

  return {
    boardPolygon: polygon,
    polygon: polygonLocal,
    groundPolygon,
    coins,
    coinScreenRadius: coinRadius,
    unit: transform.unit,
    projectLocal,
    boardToLocal,
  };
}
