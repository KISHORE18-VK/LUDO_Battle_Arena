import { HOUSES, TRACK_CELL_COUNT } from "@/game/board";

export { TRACK_CELL_COUNT };

/** All visual coordinates use this normalized, square SVG viewBox. */
export const BOARD_SIZE = 600;
export const BOARD_CENTER = { x: BOARD_SIZE / 2, y: BOARD_SIZE / 2 } as const;
export const CELL_SIZE = 29.5;
export const TRACK_CELL_SIZE = 28.4;
export const LANE_CELL_SIZE = 28.4;
export const HOME_LANE_LENGTH = 6;
export const CENTRAL_HEX_RADIUS = 25;
export const CENTRAL_TRIANGLE_RADIUS = 58;

/** A point in board-cell units, independent of the rendered SVG scale. */
export interface Point {
  x: number;
  y: number;
}

/** A point in board-cell units, independent of the rendered SVG scale. */
export interface CellCoordinate {
  column: number;
  row: number;
}

/** Board polygon type. */
export type BoardPolygon = readonly Point[];

/** Flat-top outside silhouette matches the supplied reference board. */
export const OUTER_HEX_VERTICES: BoardPolygon = [
  { x: 150, y: 42 },
  { x: 450, y: 42 },
  { x: 588, y: 300 },
  { x: 450, y: 558 },
  { x: 150, y: 558 },
  { x: 12, y: 300 },
];

/** Six house positions in the target reference order (clockwise from upper-left):
 *  0: NORTHWOLF (Green) - upper-left
 *  1: IRONCLAD (Orange) - upper-right
 *  2: DRAKONIS (Blue) - right
 *  3: ELDERGROVE (Yellow) - lower-right
 *  4: ARCANUM (Purple) - lower-left
 *  5: VALKYRIE (Red) - left
 *
 * House start cells and gateway cells follow the G-2 balanced H-1 order:
 * startCell: 0, 10, 20, 30, 40, 50
 * gatewayCell: 59, 9, 19, 29, 39, 49
 */

/** Authoritative safe cells are unchanged: each house start and its +5 cell. */
export const SAFE_CELLS: readonly Set<number> = new Set(
  HOUSES.flatMap((house) => [house.startCell, (house.startCell + 5) % TRACK_CELL_COUNT])
);

/** Balanced H-1 house selections by the permanent clockwise slot index. */
export const BALANCED_HOUSES: Record<number, string[]> = {
  2: ["VALKYRIE", "ARCANUM"],
  3: ["VALKYRIE", "NORTHWOLF", "ARCANUM"],
  4: ["VALKYRIE", "DRAKONIS", "ELDERGROVE", "ARCANUM"],
  5: ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM"],
  6: HOUSES.map((house) => house.id),
};

/** Sector angles clockwise from upper-left position (in radians). */
const sectorAngles = Array.from({ length: 6 }, (_, i) => i * 60 * Math.PI / 180);

/** Sector origins at the outer vertices of the flat-top hexagon,
 *  positioned for the reference house order:
 *  0: NORTHWOLF upper-left, 1: IRONCLAD upper-right,
 *  2: DRAKONIS right, 3: ELDERGROVE lower-right,
 *  4: ARCANUM lower-left, 5: VALKYRIE left. */
const localOrigins = [
  { x: 12, y: 300 },       // Sector 0: NORTHWOLF - upper-left vertex
  { x: 150, y: 42 },       // Sector 1: IRONCLAD - upper-right vertex
  { x: 450, y: 42 },       // Sector 2: DRAKONIS - right vertex
  { x: 588, y: 300 },      // Sector 3: ELDERGROVE - lower-right vertex
  { x: 450, y: 558 },      // Sector 4: ARCANUM - lower-left vertex
  { x: 150, y: 558 },      // Sector 5: VALKYRIE - left vertex (closes loop)
];

/** Build six sector templates, each rotated 60° from the previous.
 *  All sectors share the same local geometry; only the rotation varies.
 *  The key design:
 *  - Track positions snake clockwise around the outer edge of each sector
 *  - Three-column grid: column 0 = track (outer edge), column 1 = middle, column 2 = home lane (inward)
 *  - Home lanes are private, inward-facing, extending from gateway to centre
 *  - Gateway at track position 9 per sector (nearest home lane entry) */
export const SECTOR_GEOMETRIES: readonly {
  index: number;
  startCell: number;
  endCell: number;
  routeCenters: readonly Point[];
  gatewayPoint: Point;
  inward: Point;
  angle: number;
}[] = HOUSES.map((house, houseIndex) => {
  const angle = sectorAngles[houseIndex];
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  const localOrigin = localOrigins[houseIndex];

  // Local tangent points along the outer edge of the sector
  // (rotated by the sector angle from the base orientation)
  const localTangent = {
    x: cosA,
    y: sinA,
  };

  // Local inward points toward the board centre (90° rotated from tangent)
  const localInward = {
    x: -sinA,
    y: cosA,
  };

  // 10 track positions per sector, along the outer edge
  // Each track position moves along the tangent as row increases
  // depth = 0 means outermost edge of the sector (the actual track)
  const trackCenters = Array.from({ length: 10 }, (_, row) => {
    // Track position: row steps along the outer edge (0 to 9)
    // depth = 0 means outermost position (the track)
    // The track cells are at column 0 of the 3×10 grid
    const along = row; // 0, 1, 2, ... 9 steps along tangent
    const depth = 0; // 0 = outermost = track position

    return {
      x: Math.round(localOrigin.x + localTangent.x * along * CELL_SIZE + localInward.x * depth * CELL_SIZE),
      y: Math.round(localOrigin.y + localTangent.y * along * CELL_SIZE + localInward.y * depth * CELL_SIZE),
    };
  });

  // Gateway at the last track position (row 9), which is nearest the home lane entry
  const gatewayPoint = trackCenters[9];

  return {
    index: houseIndex,
    startCell: house.startCell,
    endCell: house.startCell + 9,
    routeCenters: trackCenters,
    gatewayPoint,
    inward: localInward,
    angle: (angle * 180) / Math.PI,
  };
});

/** House geometries use centre triangles pointing to each house's sector. */
export const HOUSE_GEOMETRIES: readonly ( {
  index: number;
  polygon: readonly Point[];
  plateCenter: Point;
  slots: readonly Point[];
  angle: number;
} )[] = HOUSES.map((_, houseIndex) => {
  // The sector that borders this house's gateway side
  const gatewaySector = SECTOR_GEOMETRIES[(houseIndex + 5) % 6];
  const dx = gatewaySector.gatewayPoint.x - BOARD_CENTER.x;
  const dy = gatewaySector.gatewayPoint.y - BOARD_CENTER.y;
  const centerAngle = Math.atan2(dy, dx);

  const polygon: readonly Point[] = [
    {
      x: Math.round(BOARD_CENTER.x + 150 * Math.cos(centerAngle - Math.PI / 6)),
      y: Math.round(BOARD_CENTER.y + 150 * Math.sin(centerAngle - Math.PI / 6)),
    },
    {
      x: Math.round(BOARD_CENTER.x + 272 * Math.cos(centerAngle)),
      y: Math.round(BOARD_CENTER.y + 272 * Math.sin(centerAngle)),
    },
    {
      x: Math.round(BOARD_CENTER.x + 150 * Math.cos(centerAngle + Math.PI / 6)),
      y: Math.round(BOARD_CENTER.y + 150 * Math.sin(centerAngle + Math.PI / 6)),
    },
  ];

  // Plate center: 226 units from centre along the sector angle
  const plateCenter: Point = {
    x: Math.round(BOARD_CENTER.x + 226 * Math.cos(centerAngle)),
    y: Math.round(BOARD_CENTER.y + 226 * Math.sin(centerAngle)),
  };

  // Four slot positions around the plate center
  const slotOffsets = [
    { x: -13, y: -13 },
    { x: 13, y: -13 },
    { x: -13, y: 13 },
    { x: 13, y: 13 },
  ];

  const radians = centerAngle;
  const slots: readonly Point[] = slotOffsets.map((offset) => ({
    x: Math.round(plateCenter.x + offset.x * Math.cos(radians) - offset.y * Math.sin(radians)),
    y: Math.round(plateCenter.y + offset.x * Math.sin(radians) + offset.y * Math.cos(radians)),
  }));

  return {
    index: houseIndex,
    polygon,
    plateCenter,
    slots,
    angle: (centerAngle * 180) / Math.PI,
  };
});

/** Central triangle polygons: six triangles meeting at centre. */
export const CENTRAL_TRIANGLE_POLYGONS: readonly Point[][] = HOUSES.map((_house, houseIndex) => {
  const centerAngle = SECTOR_GEOMETRIES[houseIndex].angle * Math.PI / 180;
  return [
    {
      x: BOARD_CENTER.x,
      y: BOARD_CENTER.y,
    },
    {
      x: Math.round(BOARD_CENTER.x + CENTRAL_TRIANGLE_RADIUS * Math.cos(centerAngle - Math.PI / 6)),
      y: Math.round(BOARD_CENTER.y + CENTRAL_TRIANGLE_RADIUS * Math.sin(centerAngle - Math.PI / 6)),
    },
    {
      x: Math.round(BOARD_CENTER.x + CENTRAL_TRIANGLE_RADIUS * Math.cos(centerAngle + Math.PI / 6)),
      y: Math.round(BOARD_CENTER.y + CENTRAL_TRIANGLE_RADIUS * Math.sin(centerAngle + Math.PI / 6)),
    },
  ];
});

/** Central hexagon: compact hexagon at board centre. */
export const CENTRAL_HEX_VERTICES: readonly Point[] = [
  {
    x: Math.round(BOARD_CENTER.x + CENTRAL_HEX_RADIUS * Math.cos(0)),
    y: Math.round(BOARD_CENTER.y + CENTRAL_HEX_RADIUS * Math.sin(0)),
  },
  {
    x: Math.round(BOARD_CENTER.x + CENTRAL_HEX_RADIUS * Math.cos(Math.PI / 3)),
    y: Math.round(BOARD_CENTER.y + CENTRAL_HEX_RADIUS * Math.sin(Math.PI / 3)),
  },
  {
    x: Math.round(BOARD_CENTER.x + CENTRAL_HEX_RADIUS * Math.cos(Math.PI / 3) * 2),
    y: Math.round(BOARD_CENTER.y + CENTRAL_HEX_RADIUS * Math.sin(Math.PI / 3) * 2),
  },
  {
    x: Math.round(BOARD_CENTER.x + CENTRAL_HEX_RADIUS * Math.cos(Math.PI)),
    y: Math.round(BOARD_CENTER.y + CENTRAL_HEX_RADIUS * Math.sin(Math.PI)),
  },
  {
    x: Math.round(BOARD_CENTER.x + CENTRAL_HEX_RADIUS * Math.cos(5 * Math.PI / 3)),
    y: Math.round(BOARD_CENTER.y + CENTRAL_HEX_RADIUS * Math.sin(5 * Math.PI / 3)),
  },
  {
    x: Math.round(BOARD_CENTER.x + CENTRAL_HEX_RADIUS * Math.cos(5 * Math.PI / 3) * 2),
    y: Math.round(BOARD_CENTER.y + CENTRAL_HEX_RADIUS * Math.sin(5 * Math.PI / 3) * 2),
  },
];

/** Convert a point to SVG coordinate cells. */
export function pointOnRay(origin: Point, radius: number, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  return {
    x: Math.round(origin.x + radius * Math.cos(radians)),
    y: Math.round(origin.y + radius * Math.sin(radians)),
  };
}

/** Convert a point to board-cell coordinates. */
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
    pointOnRay(center, radius, startDegrees + index * 60)
  );
}
