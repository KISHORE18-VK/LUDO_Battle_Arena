import {
  CELLS_PER_SECTOR,
  HOME_EXTRA_LANE_INDICES,
  HOME_LANE_CORRIDOR_CELLS,
  HOME_LANE_LENGTH,
  HOUSES,
  LANE_PROGRESS_OFFSET,
  SAFE_CELLS,
  TRACK_CELL_COUNT,
  homeLaneCellId,
} from "@/game/board";
import { calculateHouseMiniaturePlacement } from "@/animations/coins/utils/houseMiniaturePlacement";

export {
  BALANCED_HOUSES,
  BOARD_VERSION,
  CELLS_PER_SECTOR,
  FINISH_PROGRESS,
  HOME_ENTRY_PROGRESS,
  HOME_EXTRA_CELL_COUNT,
  HOME_EXTRA_LANE_INDICES,
  HOME_LANE_CORRIDOR_CELLS,
  HOME_LANE_LENGTH,
  HOME_SAFE_CELLS,
  LANE_PROGRESS_OFFSET,
  PROTECTED_CELLS,
  SAFE_CELLS,
  SAFE_STAR_OFFSET,
  SKIPPED_HOME_STRETCH_CELLS,
  TRACK_CELL_COUNT,
  homeLaneCellId,
  isHomeSafeCell,
  isSafePosition,
} from "@/game/board";

/** All visual coordinates use this normalized, square SVG viewBox. */
export const BOARD_SIZE = 600;
export const BOARD_CENTER = { x: BOARD_SIZE / 2, y: BOARD_SIZE / 2 } as const;
export const CELL_SIZE = 29.5;
export const TRACK_CELL_SIZE = CELL_SIZE;
export const LANE_CELL_SIZE = CELL_SIZE;

/** Every corridor is a canonical 3-column x 6-row grid. */
export const CORRIDOR_COLUMNS = 3;
export const CORRIDOR_ROWS = 6;
export const CORRIDOR_LANES = 3;
export const CORRIDOR_WIDTH = CORRIDOR_COLUMNS * CELL_SIZE;
export const CORRIDOR_HALF_WIDTH = CORRIDOR_WIDTH / 2;
export const CORRIDOR_LENGTH = CORRIDOR_ROWS * CELL_SIZE;

/**
 * Central triangles are congruent isosceles triangles whose bases exactly
 * tile the inner edge of each corridor and whose sides meet on the 30-degree
 * rays from the board centre. This guarantees no gaps or overlaps.
 */
export const CENTRAL_TRIANGLE_RADIUS =
  CORRIDOR_HALF_WIDTH / Math.tan(Math.PI / 6);

/** Outer hexagon side offset chosen so 6 rows + central triangle fit exactly. */
export const OUTER_HEX_APOTHEM = CENTRAL_TRIANGLE_RADIUS + CORRIDOR_LENGTH;
export const OUTER_HEX_RADIUS = OUTER_HEX_APOTHEM / Math.cos(Math.PI / 6);

/**
 * Two extra square home-path cells fit symmetrically inside each house's
 * 60-degree central triangle between the last corridor lane cell H4 and the
 * finish anchor. They are deliberately smaller than a corridor cell because a
 * full 29.5x29.5 pair cannot be placed radially inside the 60-degree wedge
 * without overlapping each other or crossing into a neighbouring house.
 */
export const HOME_EXTRA_CELL_SIZE = 16.5;
/** Clear radial gap on each side of the extra pair (H4 and the finish token). */
export const HOME_EXTRA_GAP = 0.9;
/**
 * Finish anchor radius. It keeps the 13.4 board-unit finished-token ring
 * inside the house wedge and apart from the five neighbouring finish anchors.
 */
export const FINISH_ANCHOR_RADIUS = 27.5;
/** Radial centre of *_HOME_EXTRA_1 (outer extra, next after H4). */
export const HOME_EXTRA_1_RADIUS =
  CENTRAL_TRIANGLE_RADIUS - HOME_EXTRA_GAP - HOME_EXTRA_CELL_SIZE / 2;
/** Radial centre of *_HOME_EXTRA_2 (inner extra, next before the finish). */
export const HOME_EXTRA_2_RADIUS =
  HOME_EXTRA_1_RADIUS - HOME_EXTRA_CELL_SIZE - HOME_EXTRA_GAP;
/** Ordered radial centres of the two extra cells, outer -> inner. */
export const HOME_EXTRA_RADII: readonly number[] = [
  HOME_EXTRA_1_RADIUS,
  HOME_EXTRA_2_RADIUS,
];

export interface Point {
  x: number;
  y: number;
}

export interface CellCoordinate {
  column: number;
  row: number;
}

export type BoardPolygon = readonly Point[];

function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

function roundValue(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function roundPoint(point: Point): Point {
  return { x: roundValue(point.x), y: roundValue(point.y) };
}

export function pointOnRay(origin: Point, radius: number, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  return roundPoint({
    x: origin.x + radius * Math.cos(radians),
    y: origin.y + radius * Math.sin(radians),
  });
}

function unitVector(degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  return { x: Math.cos(radians), y: Math.sin(radians) };
}

function addPoint(origin: Point, xAxis: Point, x: number, yAxis: Point, y: number): Point {
  return roundPoint({
    x: origin.x + xAxis.x * x + yAxis.x * y,
    y: origin.y + xAxis.y * x + yAxis.y * y,
  });
}

function rotateAroundCenter(point: Point, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  const dx = point.x - BOARD_CENTER.x;
  const dy = point.y - BOARD_CENTER.y;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return roundPoint({
    x: BOARD_CENTER.x + dx * cos - dy * sin,
    y: BOARD_CENTER.y + dx * sin + dy * cos,
  });
}

/** Flat-top hexagon vertices in clockwise order from the left vertex. */
export const OUTER_HEX_VERTICES: BoardPolygon = [180, 240, 300, 0, 60, 120].map(
  (angle) => pointOnRay(BOARD_CENTER, OUTER_HEX_RADIUS, angle),
);

/** Compatibility export: the outer track boundary vertices. */
export const TRACK_VERTICES: BoardPolygon = OUTER_HEX_VERTICES;

/**
 * Visual corridor sectors in clockwise order around the arena, starting at
 * the top side. Logical house order is also the clockwise track order:
 * index 0 (Valkyrie/Red) owns the top corridor, index 1 (Drakonis/Blue)
 * upper-right, index 2 (Northwolf/Green) lower-right, index 3
 * (Eldergrove/Yellow) bottom, index 4 (Arcanum/Purple) lower-left and
 * index 5 (Ironclad/Orange) upper-left. Keeping this order identical to the
 * authoritative logical order guarantees that increasing cell index advances
 * one physical cell clockwise around the board.
 */
export const CORRIDOR_HOUSE_ORDER = [0, 1, 2, 3, 4, 5] as const;
export const HOUSE_SECTOR_INDEX = [0, 1, 2, 3, 4, 5] as const;

/** Canonical visual rotation: sector k is the top template rotated k * 60deg. */
export const SECTOR_ROTATION_STEP = 60;
export const CANONICAL_CORRIDOR_AXIS = 270;

/** Corridor axis (outward from centre) per logical house index. */
export const HOUSE_CORRIDOR_ANGLES: readonly number[] = HOUSES.map((_house, houseIndex) =>
  normalizeDegrees(CANONICAL_CORRIDOR_AXIS + HOUSE_SECTOR_INDEX[houseIndex] * SECTOR_ROTATION_STEP),
);

/** House wedge vertex (clockwise from the owning corridor by 30 degrees). */
export const HOUSE_VERTEX_ANGLES: readonly number[] = HOUSE_CORRIDOR_ANGLES.map((angle) =>
  normalizeDegrees(angle + 30),
);

export const HOUSE_VERTICES: readonly Point[] = HOUSE_VERTEX_ANGLES.map((angle) =>
  pointOnRay(BOARD_CENTER, OUTER_HEX_RADIUS, angle),
);

/**
 * Corridor grid slots. Column 0 is the counter-clockwise side lane, column 1
 * is the private home lane (rows 1..5), column 2 is the clockwise side lane.
 * Rows run outward -> inward from 0..5. Every corridor cell is playable:
 * 13 track cells form the outer U (col0 rows 5..0, row0 cols 1..2, col2 rows
 * 1..5) and 5 cells in col1 rows 1..5 form the private lane.
 *
 * The track advances clockwise around the arena in logical house order 0..5.
 * Consecutive slots inside a corridor are orthogonally adjacent (one
 * CELL_SIZE). The only special transition is the shared inner corner between
 * corridors (offset +4 col2 row5 -> next corridor offset -8 col0 row5), where
 * the two cells touch diagonally without skipping any physical cell. The
 * home-entry cell is offset -4 (col0 row1), directly beside lane cell H0 at
 * the centre of the marked row1 three-cell region; the start is offset 0
 * (col2 row1) and is never used as the home-entry destination.
 */
export interface CorridorTrackSlot {
  offset: number;
  row: number;
  column: number;
}

export const CORRIDOR_TRACK_SLOTS: readonly CorridorTrackSlot[] = [
  { offset: -8, row: 5, column: 0 },
  { offset: -7, row: 4, column: 0 },
  { offset: -6, row: 3, column: 0 },
  { offset: -5, row: 2, column: 0 },
  { offset: -4, row: 1, column: 0 },
  { offset: -3, row: 0, column: 0 },
  { offset: -2, row: 0, column: 1 },
  { offset: -1, row: 0, column: 2 },
  { offset: 0, row: 1, column: 2 },
  { offset: 1, row: 2, column: 2 },
  { offset: 2, row: 3, column: 2 },
  { offset: 3, row: 4, column: 2 },
  { offset: 4, row: 5, column: 2 },
];

export type CorridorCellKind = "buffer" | "track" | "lane";

export interface CorridorGridCell {
  houseIndex: number;
  houseId: string;
  sectorIndex: number;
  row: number;
  column: number;
  /** Centre in normalized board coordinates. */
  center: Point;
  /** SVG rotation (degrees) aligning the cell with its corridor. */
  rotationDegrees: number;
  kind: CorridorCellKind;
  /** Logical main-track index for track cells, otherwise null. */
  logicalCell: number | null;
  /** Private lane index 0..4 for coloured lane cells, otherwise null. */
  laneIndex: number | null;
  /** Engine route progress 75..79 for coloured lane cells, otherwise null. */
  progress: number | null;
}

export interface CorridorNeighbours {
  previousSectorIndex: number;
  nextSectorIndex: number;
  previousHouseIndex: number;
  nextHouseIndex: number;
  previousHouseId: string;
  nextHouseId: string;
}

export interface CorridorLaneGeometry {
  column: number;
  name: "counterclockwise-track" | "home-lane" | "clockwise-track";
  kind: CorridorCellKind;
  transverseOffset: number;
  cellCenters: readonly Point[];
}

export interface CorridorSectorGeometry {
  /** Visual clockwise sector index 0..5 (rotation index). */
  index: number;
  houseIndex: number;
  houseId: string;
  /** Clockwise rotation from the canonical top corridor (k * 60deg). */
  rotationDegrees: number;
  /** Outward corridor axis angle from the board centre. */
  axisAngle: number;
  /** Clockwise transverse tangent angle (also the SVG grid rotation). */
  tangentAngle: number;
  /** Outer-centre corridor origin on the hexagon side. */
  origin: Point;
  /** Unit vector along the corridor, outward from centre to origin. */
  outward: Point;
  /** Unit vector pointing inward from origin toward centre. */
  inward: Point;
  normal: Point;
  /** Unit vector toward the clockwise side lane. */
  tangent: Point;
  corridorWidth: number;
  corridorLength: number;
  cellSize: number;
  columns: number;
  rows: number;
  /** Transverse lane centre offsets from the corridor axis. */
  lanePositions: readonly number[];
  lanes: readonly CorridorLaneGeometry[];
  startCell: number;
  endCell: number;
  gatewayCell: number;
  gatewayPoint: Point;
  routeCells: readonly number[];
  routeCenters: readonly Point[];
  neighbours: CorridorNeighbours;
  centralTriangle: BoardPolygon;
  /** 6 x 3 grid, indexed by row then column. */
  grid: readonly (readonly CorridorGridCell[])[];
}

/** Centre of a corridor cell for logical house `houseIndex` (its own corridor). */
export function corridorCellCenter(houseIndex: number, row: number, column: number): Point {
  const axisAngle = HOUSE_CORRIDOR_ANGLES[houseIndex];
  const outward = unitVector(axisAngle);
  const inward = { x: -outward.x, y: -outward.y };
  const tangent = unitVector(axisAngle + 90);
  const origin = addPoint(BOARD_CENTER, outward, OUTER_HEX_APOTHEM, tangent, 0);
  const inwardDistance = (row + 0.5) * CELL_SIZE;
  const transverse = (column - 1) * CELL_SIZE;
  return addPoint(origin, inward, inwardDistance, tangent, transverse);
}

/** Central triangle polygon for logical house `houseIndex`. */
function centralTriangleForHouse(houseIndex: number): BoardPolygon {
  const axisAngle = HOUSE_CORRIDOR_ANGLES[houseIndex];
  const outward = unitVector(axisAngle);
  const tangent = unitVector(axisAngle + 90);
  const baseCenter = addPoint(
    BOARD_CENTER,
    outward,
    CENTRAL_TRIANGLE_RADIUS,
    tangent,
    0,
  );
  const left = addPoint(baseCenter, tangent, -CORRIDOR_HALF_WIDTH, outward, 0);
  const right = addPoint(baseCenter, tangent, CORRIDOR_HALF_WIDTH, outward, 0);
  return [BOARD_CENTER, left, right];
}

/** Centre point for a finished token inside its coloured central triangle. */
export function finishPointForHouse(houseIndex: number): Point {
  return pointOnRay(
    BOARD_CENTER,
    FINISH_ANCHOR_RADIUS,
    HOUSE_CORRIDOR_ANGLES[houseIndex],
  );
}

/** Centre point for one inserted extra home-path cell (extraIndex 1 or 2). */
export function homeExtraPointForHouse(houseIndex: number, extraIndex: 1 | 2): Point {
  return pointOnRay(
    BOARD_CENTER,
    HOME_EXTRA_RADII[extraIndex - 1],
    HOUSE_CORRIDOR_ANGLES[houseIndex],
  );
}

const SECTOR_NEIGHBOUR_ORDER = CORRIDOR_HOUSE_ORDER;

/** Lookup logical cell -> corridor grid placement. */
function buildTrackCellPlacements(): ReadonlyMap<number, {
  houseIndex: number;
  row: number;
  column: number;
  offset: number;
}> {
  const placements = new Map<number, {
    houseIndex: number;
    row: number;
    column: number;
    offset: number;
  }>();
  HOUSES.forEach((house, houseIndex) => {
    for (const slot of CORRIDOR_TRACK_SLOTS) {
      const cell = ((house.startCell + slot.offset) % TRACK_CELL_COUNT + TRACK_CELL_COUNT) % TRACK_CELL_COUNT;
      if (placements.has(cell)) {
        throw new Error(`Duplicate visual placement for main-track cell ${cell}`);
      }
      placements.set(cell, {
        houseIndex,
        row: slot.row,
        column: slot.column,
        offset: slot.offset,
      });
    }
  });
  if (placements.size !== TRACK_CELL_COUNT) {
    throw new Error(`Corridor geometry did not place all ${TRACK_CELL_COUNT} main-track cells`);
  }
  return placements;
}

const TRACK_CELL_PLACEMENTS = buildTrackCellPlacements();

/** Full 3 x 6 grid for every logical house/corridor, indexed by house index. */
export const CORRIDOR_GRIDS: readonly (readonly (readonly CorridorGridCell[])[])[] = HOUSES.map(
  (house, houseIndex) => {
    const sectorIndex = HOUSE_SECTOR_INDEX[houseIndex];
    const rotationDegrees = normalizeDegrees(HOUSE_CORRIDOR_ANGLES[houseIndex] - CANONICAL_CORRIDOR_AXIS);
    return Array.from({ length: CORRIDOR_ROWS }, (_, row) =>
      Array.from({ length: CORRIDOR_COLUMNS }, (_, column) => {
        const center = corridorCellCenter(houseIndex, row, column);
        if (column === 1 && row >= 1) {
          const laneIndex = row - 1;
          return {
            houseIndex,
            houseId: house.id,
            sectorIndex,
            row,
            column,
            center,
            rotationDegrees,
            kind: "lane" as const,
            logicalCell: null,
            laneIndex,
            progress: LANE_PROGRESS_OFFSET + laneIndex,
          };
        }
        const slot = CORRIDOR_TRACK_SLOTS.find(
          (candidate) => candidate.row === row && candidate.column === column,
        );
        if (slot) {
          const logicalCell = ((house.startCell + slot.offset) % TRACK_CELL_COUNT + TRACK_CELL_COUNT) % TRACK_CELL_COUNT;
          return {
            houseIndex,
            houseId: house.id,
            sectorIndex,
            row,
            column,
            center,
            rotationDegrees,
            kind: "track" as const,
            logicalCell,
            laneIndex: null,
            progress: null,
          };
        }
        // Cells without a track slot are buffer cells (between side lane and outer wall).
        return {
          houseIndex,
          houseId: house.id,
          sectorIndex,
          row,
          column,
          center,
          rotationDegrees,
          kind: "buffer" as const,
          logicalCell: null,
          laneIndex: null,
          progress: null,
        };
      }),
    );
  },
);

/** Retained compatibility export: full 60-cell corridors have no buffer row. */
export const CORRIDOR_BUFFER_CELLS: readonly CorridorGridCell[] = CORRIDOR_GRIDS.flatMap(
  (grid) => grid.flat().filter((cell) => cell.kind === "buffer"),
);

/** Shared 60-position main-track coordinate array indexed by logical cell. */
export const MAIN_TRACK_COORDINATES: readonly Point[] = Array.from(
  { length: TRACK_CELL_COUNT },
  (_, cell) => {
    const placement = TRACK_CELL_PLACEMENTS.get(cell)!;
    return corridorCellCenter(placement.houseIndex, placement.row, placement.column);
  },
);

/** Grid rotation for every logical main-track cell. */
export const MAIN_TRACK_ANGLES: readonly number[] = Array.from(
  { length: TRACK_CELL_COUNT },
  (_, cell) => {
    const placement = TRACK_CELL_PLACEMENTS.get(cell)!;
    return normalizeDegrees(
      HOUSE_CORRIDOR_ANGLES[placement.houseIndex] - CANONICAL_CORRIDOR_AXIS,
    );
  },
);

/** Owning visual corridor/house index for every logical main-track cell. */
export const MAIN_TRACK_CORRIDORS: readonly number[] = Array.from(
  { length: TRACK_CELL_COUNT },
  (_, cell) => TRACK_CELL_PLACEMENTS.get(cell)!.houseIndex,
);

export interface MainTrackCellGeometry {
  cell: number;
  corridorHouseIndex: number;
  corridorHouseId: string;
  sectorIndex: number;
  row: number;
  column: number;
  offset: number;
  center: Point;
  rotationDegrees: number;
}

export const MAIN_TRACK_CELL_GEOMETRY: readonly MainTrackCellGeometry[] = Array.from(
  { length: TRACK_CELL_COUNT },
  (_, cell) => {
    const placement = TRACK_CELL_PLACEMENTS.get(cell)!;
    return {
      cell,
      corridorHouseIndex: placement.houseIndex,
      corridorHouseId: HOUSES[placement.houseIndex].id,
      sectorIndex: HOUSE_SECTOR_INDEX[placement.houseIndex],
      row: placement.row,
      column: placement.column,
      offset: placement.offset,
      center: MAIN_TRACK_COORDINATES[cell],
      rotationDegrees: MAIN_TRACK_ANGLES[cell],
    };
  },
);

/** Shared coordinates for every house's designated home-entry (gateway) cell. */
export const GATEWAY_COORDINATES: readonly Point[] = HOUSES.map(
  (house) => MAIN_TRACK_COORDINATES[house.gatewayCell],
);

/**
 * Shared eight-position private home-path coordinates indexed
 * [houseIndex][laneIndex]. Lanes 0..4 are the five coloured middle-column cells
 * running inward from the home-entry connection, lanes 5 and 6 are the two
 * inserted extra cells (*_HOME_EXTRA_1 / *_HOME_EXTRA_2), and lane 7 is the
 * finish anchor inside that house's central triangle.
 */
export const HOME_LANE_COORDINATES: readonly (readonly Point[])[] = HOUSES.map(
  (_house, houseIndex) =>
    Array.from({ length: HOME_LANE_LENGTH }, (_, laneIndex) => {
      if (laneIndex < HOME_LANE_CORRIDOR_CELLS) {
        return corridorCellCenter(houseIndex, laneIndex + 1, 1);
      }
      if (HOME_EXTRA_LANE_INDICES.includes(laneIndex)) {
        const extraIndex = (laneIndex - HOME_LANE_CORRIDOR_CELLS + 1) as 1 | 2;
        return homeExtraPointForHouse(houseIndex, extraIndex);
      }
      return finishPointForHouse(houseIndex);
    }),
);

export interface HomeExtraCellGeometry {
  houseIndex: number;
  houseId: string;
  colour: string;
  cellId: string;
  extraIndex: 1 | 2;
  laneIndex: number;
  progress: number;
  center: Point;
  size: number;
  radius: number;
  rotationDegrees: number;
}

/** Ordered extra home-path cell geometry for all six houses. */
export const HOME_EXTRA_CELL_GEOMETRY: readonly HomeExtraCellGeometry[] =
  HOUSES.flatMap((house, houseIndex) =>
    ([1, 2] as const).map((extraIndex) => {
      const laneIndex = HOME_LANE_CORRIDOR_CELLS + extraIndex - 1;
      return {
        houseIndex,
        houseId: house.id,
        colour: house.colour,
        cellId: homeLaneCellId(house.id, laneIndex),
        extraIndex,
        laneIndex,
        progress: LANE_PROGRESS_OFFSET + laneIndex,
        center: HOME_LANE_COORDINATES[houseIndex][laneIndex],
        size: HOME_EXTRA_CELL_SIZE,
        radius: HOME_EXTRA_RADII[extraIndex - 1],
        rotationDegrees: normalizeDegrees(
          HOUSE_CORRIDOR_ANGLES[houseIndex] - CANONICAL_CORRIDOR_AXIS,
        ),
      };
    }),
  );

/** Shared safe-cell coordinates keyed by logical cell index. */
export const SAFE_CELL_COORDINATES: ReadonlyMap<number, Point> = new Map(
  [...SAFE_CELLS]
    .sort((a, b) => a - b)
    .map((cell) => [cell, MAIN_TRACK_COORDINATES[cell]] as const),
);

/** Central triangle polygons indexed by logical house index. */
export const CENTRAL_TRIANGLE_POLYGONS: readonly BoardPolygon[] = HOUSES.map(
  (_house, houseIndex) => centralTriangleForHouse(houseIndex),
);

/** Six visual corridor sectors in clockwise order; sector k rotates k * 60deg. */
export const CORRIDOR_SECTORS: readonly CorridorSectorGeometry[] = Array.from(
  { length: 6 },
  (_, sectorIndex) => {
    const houseIndex = CORRIDOR_HOUSE_ORDER[sectorIndex];
    const house = HOUSES[houseIndex];
    const axisAngle = normalizeDegrees(
      CANONICAL_CORRIDOR_AXIS + sectorIndex * SECTOR_ROTATION_STEP,
    );
    const rotationDegrees = sectorIndex * SECTOR_ROTATION_STEP;
    const outward = unitVector(axisAngle);
    const inward = { x: -outward.x, y: -outward.y };
    const tangent = unitVector(axisAngle + 90);
    const origin = addPoint(BOARD_CENTER, outward, OUTER_HEX_APOTHEM, tangent, 0);
    const grid = CORRIDOR_GRIDS[houseIndex];
    const previousSectorIndex = (sectorIndex + 5) % 6;
    const nextSectorIndex = (sectorIndex + 1) % 6;
    const previousHouseIndex = SECTOR_NEIGHBOUR_ORDER[previousSectorIndex];
    const nextHouseIndex = SECTOR_NEIGHBOUR_ORDER[nextSectorIndex];
    const routeCells = [...CORRIDOR_TRACK_SLOTS]
      .sort((a, b) => a.offset - b.offset)
      .map((slot) => (
        ((house.startCell + slot.offset) % TRACK_CELL_COUNT + TRACK_CELL_COUNT) % TRACK_CELL_COUNT
      ));
    const lanePositions = Array.from(
      { length: CORRIDOR_COLUMNS },
      (_, column) => (column - 1) * CELL_SIZE,
    );
    const lanes: CorridorLaneGeometry[] = Array.from({ length: CORRIDOR_COLUMNS }, (_, column) => ({
      column,
      name: column === 0
        ? "counterclockwise-track"
        : column === 2
          ? "clockwise-track"
          : "home-lane",
      kind: column === 1 ? "lane" : "track",
      transverseOffset: (column - 1) * CELL_SIZE,
      cellCenters: Array.from(
        { length: CORRIDOR_ROWS },
        (_, row) => corridorCellCenter(houseIndex, row, column),
      ),
    }));
    return {
      index: sectorIndex,
      houseIndex,
      houseId: house.id,
      rotationDegrees,
      axisAngle,
      tangentAngle: normalizeDegrees(axisAngle + 90),
      origin,
      outward,
      inward,
      normal: inward,
      tangent,
      corridorWidth: CORRIDOR_WIDTH,
      corridorLength: CORRIDOR_LENGTH,
      cellSize: CELL_SIZE,
      columns: CORRIDOR_COLUMNS,
      rows: CORRIDOR_ROWS,
      lanePositions,
      lanes,
      startCell: house.startCell,
      endCell: (house.startCell + CELLS_PER_SECTOR - 1) % TRACK_CELL_COUNT,
      gatewayCell: house.gatewayCell,
      gatewayPoint: GATEWAY_COORDINATES[houseIndex],
      routeCells,
      routeCenters: routeCells.map((cell) => MAIN_TRACK_COORDINATES[cell]),
      neighbours: {
        previousSectorIndex,
        nextSectorIndex,
        previousHouseIndex,
        nextHouseIndex,
        previousHouseId: HOUSES[previousHouseIndex].id,
        nextHouseId: HOUSES[nextHouseIndex].id,
      },
      centralTriangle: CENTRAL_TRIANGLE_POLYGONS[houseIndex],
      grid,
    };
  },
);

/**
 * Compatibility orientation array indexed by logical house index. Each entry
 * points at the house's visual corridor sector; all six were generated by
 * rotating the same canonical corridor template in 60-degree steps.
 */
export const SECTOR_ORIENTATIONS = HOUSES.map((house) => {
  const sector = CORRIDOR_SECTORS[HOUSE_SECTOR_INDEX[house.index]];
  return {
    index: house.index,
    houseId: house.id,
    sectorIndex: sector.index,
    vertexAngle: HOUSE_VERTEX_ANGLES[house.index],
    laneAngle: sector.axisAngle,
    tangentAngle: sector.tangentAngle,
    rotationDegrees: sector.rotationDegrees,
    gatewayPoint: sector.gatewayPoint,
    inward: sector.inward,
    outward: sector.outward,
    tangent: sector.tangent,
    origin: sector.origin,
    corridorWidth: sector.corridorWidth,
    corridorLength: sector.corridorLength,
    cellSize: sector.cellSize,
    lanePositions: sector.lanePositions,
    neighbours: sector.neighbours,
    angle: sector.rotationDegrees,
  };
});

/** Logical house-indexed view of the shared corridor template. */
export const HOUSE_CORRIDOR_GEOMETRY = HOUSES.map(
  (_house, houseIndex) => CORRIDOR_SECTORS[HOUSE_SECTOR_INDEX[houseIndex]],
);

/** Compatibility view consumed by the layout tests and UI sections. */
export const SECTOR_GEOMETRIES: readonly {
  index: number;
  houseIndex: number;
  houseId: string;
  startCell: number;
  endCell: number;
  routeCenters: readonly Point[];
  routeCells: readonly number[];
  gatewayCell: number;
  gatewayPoint: Point;
  inward: Point;
  angle: number;
  laneAngle: number;
  tangentAngle: number;
  rotationDegrees: number;
  origin: Point;
  tangent: Point;
  normal: Point;
  corridorWidth: number;
  corridorLength: number;
  cellSize: number;
  lanePositions: readonly number[];
  neighbours: CorridorNeighbours;
  centralTriangle: BoardPolygon;
}[] = CORRIDOR_SECTORS.map((sector) => ({
  index: sector.index,
  houseIndex: sector.houseIndex,
  houseId: sector.houseId,
  startCell: sector.startCell,
  endCell: sector.endCell,
  routeCenters: sector.routeCenters,
  routeCells: sector.routeCells,
  gatewayCell: sector.gatewayCell,
  gatewayPoint: sector.gatewayPoint,
  inward: sector.inward,
  angle: sector.rotationDegrees,
  laneAngle: sector.axisAngle,
  tangentAngle: sector.tangentAngle,
  rotationDegrees: sector.rotationDegrees,
  origin: sector.origin,
  tangent: sector.tangent,
  normal: sector.normal,
  corridorWidth: sector.corridorWidth,
  corridorLength: sector.corridorLength,
  cellSize: sector.cellSize,
  lanePositions: sector.lanePositions,
  neighbours: sector.neighbours,
  centralTriangle: sector.centralTriangle,
}));

/* --------------------------- Neighbour topology -------------------------- */

/** Logical circular route neighbours (previous/next cell mod 60). */
export const TRACK_ROUTE_NEIGHBOURS: ReadonlyMap<number, readonly [number, number]> = new Map(
  Array.from({ length: TRACK_CELL_COUNT }, (_, cell) => [
    cell,
    [((cell + TRACK_CELL_COUNT - 1) % TRACK_CELL_COUNT), (cell + 1) % TRACK_CELL_COUNT] as const,
  ]),
);

/**
 * Physical grid-adjacent main-track cells. Within each corridor the two side
 * lanes are separated by the private home lane, so physical neighbours are the
 * longitudinal neighbours in the same side lane.
 */
export const TRACK_GRID_NEIGHBOURS: ReadonlyMap<number, readonly number[]> = (() => {
  const neighbours = new Map<number, number[]>();
  for (let cell = 0; cell < TRACK_CELL_COUNT; cell += 1) neighbours.set(cell, []);
  for (const grid of CORRIDOR_GRIDS) {
    for (let row = 0; row < CORRIDOR_ROWS; row += 1) {
      for (let column = 0; column < CORRIDOR_COLUMNS; column += 1) {
        const current = grid[row][column].logicalCell;
        if (current === null) continue;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
          const nextRow = row + dr;
          const nextColumn = column + dc;
          if (nextRow < 0 || nextRow >= CORRIDOR_ROWS) continue;
          if (nextColumn < 0 || nextColumn >= CORRIDOR_COLUMNS) continue;
          const next = grid[nextRow][nextColumn].logicalCell;
          if (next === null) continue;
          neighbours.get(current)!.push(next);
        }
      }
    }
  }
  return neighbours;
})();

/* ------------------------------ House wedges ----------------------------- */

const HOUSE_PLATE_RADIUS = 212.5;
export const HOUSE_PLATE_SIZE = 79.5;
export const HOUSE_PLATE_CORNER_RADIUS = 9;
export const HOUSE_SLOT_RADIUS = 14.7;

function plateRotation(vertexAngle: number): number {
  const reduced = ((vertexAngle % 90) + 90) % 90;
  return reduced > 45 ? reduced - 90 : reduced;
}

/**
 * Outer house wedges and their four world-coordinate token slots. Each wedge
 * fills the corner between its house vertex and the two adjacent corridors;
 * the shared inner point at radius 3 * CELL_SIZE joins the central triangles.
 */
export const HOUSE_GEOMETRIES: readonly {
  index: number;
  houseId: string;
  polygon: BoardPolygon;
  plateCenter: Point;
  slots: readonly Point[];
  angle: number;
  vertexAngle: number;
  corridorAngle: number;
}[] = HOUSES.map((house, houseIndex) => {
  const vertexAngle = HOUSE_VERTEX_ANGLES[houseIndex];
  const corridorAngle = HOUSE_CORRIDOR_ANGLES[houseIndex];
  const angle = plateRotation(vertexAngle);
  const plateCenter = pointOnRay(BOARD_CENTER, HOUSE_PLATE_RADIUS, vertexAngle);

  const sharedInnerPoint = pointOnRay(BOARD_CENTER, 3 * CELL_SIZE, vertexAngle);
  const previousCorridorAxis = normalizeDegrees(corridorAngle);
  const nextCorridorAxis = normalizeDegrees(corridorAngle + 60);
  // The corridor at `corridorAngle` is clockwise from the vertex direction,
  // and the previous visual corridor is counter-clockwise from it.
  const previousOutward = unitVector(previousCorridorAxis);
  const previousTangent = unitVector(previousCorridorAxis + 90);
  const nextOutward = unitVector(nextCorridorAxis);
  const nextTangent = unitVector(nextCorridorAxis + 90);
  const outerCornerClockwise = addPoint(
    addPoint(BOARD_CENTER, previousOutward, OUTER_HEX_APOTHEM, previousTangent, 0),
    previousTangent,
    CORRIDOR_HALF_WIDTH,
    previousOutward,
    0,
  );
  const outerCornerCounterClockwise = addPoint(
    addPoint(BOARD_CENTER, nextOutward, OUTER_HEX_APOTHEM, nextTangent, 0),
    nextTangent,
    -CORRIDOR_HALF_WIDTH,
    nextOutward,
    0,
  );
  const outerVertex = pointOnRay(BOARD_CENTER, OUTER_HEX_RADIUS, vertexAngle);
  const polygon: BoardPolygon = [
    sharedInnerPoint,
    outerCornerClockwise,
    outerVertex,
    outerCornerCounterClockwise,
  ];

  // Home slot anchors are presentation coordinates. They are calculated from
  // each real house polygon so the four coins frame a validated center area.
  const slots = calculateHouseMiniaturePlacement(polygon, {
    coinRadius: HOUSE_SLOT_RADIUS,
  }).coinAnchors.map(roundPoint);

  return {
    index: houseIndex,
    houseId: house.id,
    polygon,
    plateCenter,
    slots,
    angle,
    vertexAngle,
    corridorAngle,
  };
});

/* ------------------------------- Utilities ------------------------------- */

/** Convert a point to board-cell coordinates relative to the centre. */
export function toCellCoordinate(point: Point): CellCoordinate {
  return {
    column: Math.round((point.x - BOARD_CENTER.x) / CELL_SIZE),
    row: Math.round((point.y - BOARD_CENTER.y) / CELL_SIZE),
  };
}

/** Convert polygon points to SVG path string. */
export function toSvgPoints(polygon: BoardPolygon): string {
  return polygon.map(({ x, y }) => `${x},${y}`).join(" ");
}

/** Create a regular hexagon shape. */
export function regularHexagon(center: Point, radius: number, startDegrees = -90): BoardPolygon {
  return Array.from({ length: 6 }, (_, index) =>
    pointOnRay(center, radius, startDegrees + index * 60),
  );
}

/** Rotate a corridor template point around the board centre (helper for tests). */
export function rotatePointAroundCenter(point: Point, degrees: number): Point {
  return rotateAroundCenter(point, degrees);
}
