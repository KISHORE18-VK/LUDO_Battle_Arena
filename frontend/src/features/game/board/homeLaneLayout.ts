import { HOUSES, LANE_PROGRESS_OFFSET } from "@/game/board";
import {
  HOME_LANE_COORDINATES,
  HOME_LANE_LENGTH,
  HOUSE_CORRIDOR_GEOMETRY,
  toCellCoordinate,
  type CellCoordinate,
  type Point,
} from "./boardGeometry";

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

/**
 * Six private inward lanes, one per house, sharing the canonical corridor
 * geometry. Lane cells 0..4 are the coloured middle-column cells starting at
 * the house's own designated home entry; lane 5 is the finish inside its
 * central triangle. Progress values are 75 + laneIndex (75..80).
 */
export const HOME_LANE_LAYOUT: readonly HomeLaneCellLayout[][] = HOUSES.map(
  (house, houseIndex) => {
    const corridor = HOUSE_CORRIDOR_GEOMETRY[houseIndex];
    return HOME_LANE_COORDINATES[houseIndex].map((center, laneIndex) => ({
      houseIndex,
      houseId: house.id,
      laneIndex,
      progress: LANE_PROGRESS_OFFSET + laneIndex,
      center,
      coordinate: toCellCoordinate(center),
      angle: corridor.tangentAngle,
      isFinish: laneIndex === HOME_LANE_LENGTH - 1,
    }));
  },
);

/** Return the lane cell for a given house and lane index. */
export function laneCellAt(houseIndex: number, laneIndex: number): HomeLaneCellLayout {
  const cells = HOME_LANE_LAYOUT[houseIndex] ?? HOME_LANE_LAYOUT[0];
  const normalized = Math.max(0, Math.min(HOME_LANE_LENGTH - 1, laneIndex));
  return cells[normalized];
}
