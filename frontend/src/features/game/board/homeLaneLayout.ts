import { HOUSES, TRACK_CELL_COUNT } from "@/game/board";
import {
  BOARD_CENTER,
  CELL_SIZE,
  HOME_LANE_LENGTH,
  SECTOR_GEOMETRIES,
  type CellCoordinate,
  type Point,
  toCellCoordinate,
} from "./boardGeometry";
import { trackCellAt } from "./boardLayout";

export interface HomeLaneCellLayout {
  houseIndex: number;
  houseId: string;
  laneIndex: number;
  progress: number;
  center: Point;
  coordinate: CellCoordinate;
  angle: number;
  isFinish: boolean;
}

/** Each sector's home lane extends inward from its gateway toward the board centre.
 *  Home lanes are the private coloured lanes belonging to one house each.
 *  Lane 0 is closest to the gateway, lane 5 (isFinish=true) is the finish position.
 *  Progress values: 60 + laneIndex (60-65), preserving game contracts. */
export const HOME_LANE_LAYOUT: readonly HomeLaneCellLayout[][] = HOUSES.map(
  (house) => {
    // Get gateway center from the track cell at the house's gateway cell
    const gatewayTrack = trackCellAt(house.gatewayCell);
    const gatewayCenter = gatewayTrack.center;

    // Compute radial direction from gateway to board centre
    const dx = BOARD_CENTER.x - gatewayCenter.x;
    const dy = BOARD_CENTER.y - gatewayCenter.y;
    const length = Math.hypot(dx, dy);
    const unitX = dx / length;
    const unitY = dy / length;

    // Get the sector angle for this house
    const sector = SECTOR_GEOMETRIES[house.index];

    return Array.from({ length: HOME_LANE_LENGTH }, (_, laneIndex) => {
      // Home lane extends inward from gateway, with cells spaced CELL_SIZE apart
      // Lane 0 is at CELL_SIZE from gateway, lane 1 at 2*CELL_SIZE, etc.
      // Lane 5 (isFinish=true) is the finish position
      const distance = CELL_SIZE * (laneIndex + 1);
      const center = {
        x: Math.round(gatewayCenter.x + unitX * distance),
        y: Math.round(gatewayCenter.y + unitY * distance),
      };
      const coordinate = toCellCoordinate(center);
      return {
        houseIndex: house.index,
        houseId: house.id,
        laneIndex,
        progress: TRACK_CELL_COUNT + laneIndex, // 60 + laneIndex
        center,
        coordinate,
        angle: sector.angle,
        isFinish: laneIndex === HOME_LANE_LENGTH - 1,
      };
    });
  },
);

/** Return the lane cell for a given house and lane index. */
export function laneCellAt(houseIndex: number, laneIndex: number): HomeLaneCellLayout {
  const cells = HOME_LANE_LAYOUT[houseIndex] ?? HOME_LANE_LAYOUT[0];
  const normalized = Math.max(0, Math.min(HOME_LANE_LENGTH - 1, laneIndex));
  return cells[normalized];
}