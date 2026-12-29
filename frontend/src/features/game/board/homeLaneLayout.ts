import {
  HOME_EXTRA_LANE_INDICES,
  HOME_LANE_CORRIDOR_CELLS,
  HOME_LANE_LENGTH,
  HOUSES,
  LANE_PROGRESS_OFFSET,
  homeLaneCellId,
} from "@/game/board";
import {
  CELL_SIZE,
  HOME_EXTRA_CELL_SIZE,
  HOME_LANE_COORDINATES,
  HOUSE_CORRIDOR_GEOMETRY,
  toCellCoordinate,
  type CellCoordinate,
  type Point,
} from "./boardGeometry";

export interface HomeLaneCellLayout {
  houseIndex: number;
  houseId: string;
  /** Stable backend-compatible cell id (e.g. VALKYRIE_HOME_EXTRA_1). */
  cellId: string;
  laneIndex: number;
  progress: number;
  center: Point;
  coordinate: CellCoordinate;
  angle: number;
  isFinish: boolean;
  isExtra: boolean;
  /** 1 or 2 for inserted extra cells, otherwise null. */
  extraIndex: number | null;
  /** Visual square size in board units. */
  cellSize: number;
}

/**
 * Six private inward home paths, one per house, sharing the canonical corridor
 * geometry. Lane cells 0..4 are the coloured middle-column cells starting at
 * the house's own designated home entry; lanes 5 and 6 are the two inserted
 * extra home-path cells and lane 7 is the finish inside its central triangle.
 * Progress values are 75 + laneIndex (75..82).
 */
export const HOME_LANE_LAYOUT: readonly HomeLaneCellLayout[][] = HOUSES.map(
  (house, houseIndex) => {
    const corridor = HOUSE_CORRIDOR_GEOMETRY[houseIndex];
    return HOME_LANE_COORDINATES[houseIndex].map((center, laneIndex) => {
      const isFinish = laneIndex === HOME_LANE_LENGTH - 1;
      const isExtra = HOME_EXTRA_LANE_INDICES.includes(laneIndex);
      return {
        houseIndex,
        houseId: house.id,
        cellId: homeLaneCellId(house.id, laneIndex),
        laneIndex,
        progress: LANE_PROGRESS_OFFSET + laneIndex,
        center,
        coordinate: toCellCoordinate(center),
        angle: corridor.tangentAngle,
        isFinish,
        isExtra,
        extraIndex: isExtra ? laneIndex - HOME_LANE_CORRIDOR_CELLS + 1 : null,
        cellSize: isExtra ? HOME_EXTRA_CELL_SIZE : CELL_SIZE,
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
