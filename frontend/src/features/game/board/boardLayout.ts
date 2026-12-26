import { CELLS_PER_SECTOR, HOUSES, SAFE_CELLS, TRACK_CELL_COUNT } from "@/game/board";
import {
  CORRIDOR_SECTORS,
  HOUSE_SECTOR_INDEX,
  MAIN_TRACK_ANGLES,
  MAIN_TRACK_CELL_GEOMETRY,
  MAIN_TRACK_COORDINATES,
  MAIN_TRACK_CORRIDORS,
  toCellCoordinate,
  type CellCoordinate,
  type Point,
} from "./boardGeometry";

export interface TrackCellLayout {
  cell: number;
  coordinate: CellCoordinate;
  center: Point;
  angle: number;
  /** Logical thirteen-cell sector group (floor(cell / 13)) used for rendering. */
  sector: number;
  /** Physical corridor/house index whose 3-lane grid contains this cell. */
  corridor: number;
  side: number;
  /** Corridor grid placement for validation and geometry consumers. */
  row: number;
  column: number;
  visualSector: number;
  houseId: string;
  isSafe: boolean;
  isStart: boolean;
  isGateway: boolean;
  gatewayOfHouse: string | null;
}

/**
 * Explicit 78-position route laid out on six 3-lane x 6-row corridors.
 * Every logical cell 0..77 maps one-to-one to a corridor cell and consecutive
 * cell indices advance clockwise through the corridors in logical house order
 * (0..5). Each physical corridor holds thirteen consecutive logical positions,
 * while the rendering `sector` remains floor(cell / 13) for the thirteen-cell
 * logical start blocks.
 */
export const MAIN_TRACK_LAYOUT: readonly TrackCellLayout[] = Array.from(
  { length: TRACK_CELL_COUNT },
  (_, cell) => {
    const geometry = MAIN_TRACK_CELL_GEOMETRY[cell];
    const corridor = MAIN_TRACK_CORRIDORS[cell];
    const corridorGeometry = CORRIDOR_SECTORS[HOUSE_SECTOR_INDEX[corridor]];
    const sector = Math.floor(cell / CELLS_PER_SECTOR);
    const house = HOUSES[sector];
    const center = MAIN_TRACK_COORDINATES[cell];
    const gatewayHouse = HOUSES.find((candidate) => candidate.gatewayCell === cell);
    return {
      cell,
      coordinate: toCellCoordinate(center),
      center,
      angle: MAIN_TRACK_ANGLES[cell],
      sector,
      corridor,
      side: corridorGeometry.index,
      row: geometry.row,
      column: geometry.column,
      visualSector: geometry.sectorIndex,
      houseId: house.id,
      isSafe: SAFE_CELLS.has(cell),
      isStart: house.startCell === cell,
      isGateway: gatewayHouse !== undefined,
      gatewayOfHouse: gatewayHouse?.id ?? null,
    };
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
