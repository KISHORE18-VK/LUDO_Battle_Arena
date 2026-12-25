import { HOUSES, SAFE_CELLS, TRACK_CELL_COUNT } from "@/game/board";
import { SECTOR_GEOMETRIES, toCellCoordinate, type CellCoordinate, type Point } from "./boardGeometry";

export interface TrackCellLayout {
  cell: number;
  coordinate: CellCoordinate;
  center: Point;
  angle: number;
  sector: number;
  houseId: string;
  isSafe: boolean;
  isStart: boolean;
  isGateway: boolean;
  gatewayOfHouse: string | null;
}

/** Explicit route-index lookup: sixty track cells through the six-connected sector grid.
 *  Each sector contributes 10 track cells along its outer edge.
 *  The complete 60-position route snakes clockwise around the board.
 *  Logical route position 0-59 maps to exactly one visual cell.
 *  Track positions at column 0 of each 3×10 row (offset * 3 + 0). */
export const MAIN_TRACK_LAYOUT: readonly TrackCellLayout[] = SECTOR_GEOMETRIES.flatMap(
  (sector) => {
    const house = HOUSES[sector.index];
    return Array.from({ length: 10 }, (_, offset) => {
      // Track position offset (0-9) within this sector
      // Track centers are at routeCenters[offset] (the 10 track positions per sector)
      // The track is at column 0 of each 3×10 row, so index = offset
      const center = sector.routeCenters[offset];
      const cell = sector.startCell + offset;
      const gatewayHouse = HOUSES.find((candidate) => candidate.gatewayCell === cell);
      return {
        cell,
        coordinate: toCellCoordinate(center),
        center,
        angle: sector.angle,
        sector: sector.index,
        houseId: house.id,
        isSafe: SAFE_CELLS.has(cell),
        isStart: house.startCell === cell,
        isGateway: gatewayHouse !== undefined,
        gatewayOfHouse: gatewayHouse?.id ?? null,
      };
    });
  },
);

/** Map from track cell index to its layout data. */
export const MAIN_TRACK_BY_INDEX: ReadonlyMap<number, TrackCellLayout> = new Map(
  MAIN_TRACK_LAYOUT.map((cell) => [cell.cell, cell]),
);

/** Return the layout for a given track cell number. */
export function trackCellAt(cell: number): TrackCellLayout {
  const normalized = ((cell % TRACK_CELL_COUNT) + TRACK_CELL_COUNT) % TRACK_CELL_COUNT;
  return MAIN_TRACK_LAYOUT[normalized];
}