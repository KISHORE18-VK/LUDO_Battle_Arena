import { describe, expect, it } from "vitest";
import { HOUSES } from "@/game/board";
import {
  BOARD_CENTER,
  BOARD_SIZE,
  CELL_SIZE,
  CENTRAL_TRIANGLE_POLYGONS,
  CENTRAL_TRIANGLE_RADIUS,
  CORRIDOR_BUFFER_CELLS,
  CORRIDOR_GRIDS,
  CORRIDOR_HOUSE_ORDER,
  CORRIDOR_LENGTH,
  CORRIDOR_ROWS,
  CORRIDOR_SECTORS,
  CORRIDOR_WIDTH,
  GATEWAY_COORDINATES,
  HOME_LANE_COORDINATES,
  HOME_LANE_LENGTH,
  HOUSE_CORRIDOR_ANGLES,
  HOUSE_CORRIDOR_GEOMETRY,
  HOUSE_GEOMETRIES,
  HOUSE_SECTOR_INDEX,
  HOUSE_VERTEX_ANGLES,
  MAIN_TRACK_ANGLES,
  MAIN_TRACK_CELL_GEOMETRY,
  MAIN_TRACK_COORDINATES,
  MAIN_TRACK_CORRIDORS,
  OUTER_HEX_APOTHEM,
  OUTER_HEX_VERTICES,
  SECTOR_GEOMETRIES,
  SECTOR_ORIENTATIONS,
  TRACK_GRID_NEIGHBOURS,
  TRACK_ROUTE_NEIGHBOURS,
  TRACK_VERTICES,
  rotatePointAroundCenter,
  type Point,
} from "@/features/game/board/boardGeometry";

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

function pointInTriangle(point: Point, triangle: readonly Point[]): boolean {
  const [a, b, c] = triangle;
  const area = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const total = area(a, b, c);
  const s1 = area(point, a, b);
  const s2 = area(point, b, c);
  const s3 = area(point, c, a);
  const inside = (s1 <= 0 && s2 <= 0 && s3 <= 0) || (s1 >= 0 && s2 >= 0 && s3 >= 0);
  return inside && Math.abs(Math.abs(s1) + Math.abs(s2) + Math.abs(s3) - Math.abs(total)) < 1;
}

describe("board geometry", () => {
  it("uses a normalized square viewBox and a six-vertex outer boundary", () => {
    expect(BOARD_SIZE).toBe(600);
    expect(BOARD_CENTER).toEqual({ x: 300, y: 300 });
    expect(OUTER_HEX_VERTICES).toHaveLength(6);
    expect(TRACK_VERTICES).toEqual(OUTER_HEX_VERTICES);
    expect(OUTER_HEX_VERTICES.every(({ x, y }) => x >= 0 && x <= BOARD_SIZE && y >= 0 && y <= BOARD_SIZE)).toBe(true);
  });

  it("derives all six 3-lane x 6-row corridors from one 60-degree rotated template", () => {
    expect(CORRIDOR_SECTORS).toHaveLength(6);
    expect(CORRIDOR_SECTORS.map(({ rotationDegrees }) => rotationDegrees)).toEqual([
      0, 60, 120, 180, 240, 300,
    ]);
    expect(CORRIDOR_SECTORS.map(({ houseId }) => houseId)).toEqual(
      CORRIDOR_HOUSE_ORDER.map((houseIndex) => HOUSES[houseIndex].id),
    );
    const canonical = CORRIDOR_SECTORS[0];
    const canonicalGrid = CORRIDOR_GRIDS[canonical.houseIndex];
    for (const sector of CORRIDOR_SECTORS) {
      expect(sector.columns).toBe(3);
      expect(sector.rows).toBe(CORRIDOR_ROWS);
      expect(sector.rows).toBe(6);
      expect(sector.corridorWidth).toBeCloseTo(CORRIDOR_WIDTH, 6);
      expect(sector.corridorWidth).toBeCloseTo(3 * CELL_SIZE, 6);
      expect(sector.corridorLength).toBeCloseTo(CORRIDOR_LENGTH, 6);
      expect(sector.corridorLength).toBeCloseTo(6 * CELL_SIZE, 6);
      expect(sector.cellSize).toBe(CELL_SIZE);
      expect(sector.lanePositions).toEqual([-CELL_SIZE, 0, CELL_SIZE]);
      expect(sector.lanes).toHaveLength(3);
      expect(sector.lanes.map(({ column }) => column)).toEqual([0, 1, 2]);
      expect(sector.lanes.map(({ name }) => name)).toEqual([
        "counterclockwise-track", "home-lane", "clockwise-track",
      ]);
      expect(sector.lanes.every(({ cellCenters }) => cellCenters.length === 6)).toBe(true);
      expect(Math.abs(Math.hypot(sector.tangent.x, sector.tangent.y) - 1)).toBeLessThan(1e-6);
      expect(Math.abs(Math.hypot(sector.normal.x, sector.normal.y) - 1)).toBeLessThan(1e-6);
      expect(Math.abs(dot(sector.tangent, sector.normal))).toBeLessThan(1e-6);
      expect(distance(sector.origin, BOARD_CENTER)).toBeCloseTo(OUTER_HEX_APOTHEM, 2);
      expect(sector.neighbours.nextSectorIndex).toBe((sector.index + 1) % 6);
      expect(sector.neighbours.previousSectorIndex).toBe((sector.index + 5) % 6);

      const sectorGrid = CORRIDOR_GRIDS[sector.houseIndex];
      for (let row = 0; row < CORRIDOR_ROWS; row += 1) {
        for (let column = 0; column < 3; column += 1) {
          const rotated = rotatePointAroundCenter(canonicalGrid[row][column].center, sector.rotationDegrees);
          expect(distance(rotated, sectorGrid[row][column].center)).toBeLessThan(0.01);
        }
      }
    }
    // Visual clockwise corridor order follows the authoritative logical house
    // order so increasing cell indices physically advance clockwise.
    expect(CORRIDOR_SECTORS.map(({ houseIndex }) => houseIndex)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(HOUSES.map(({ id }) => id)).toEqual([
      "VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM", "IRONCLAD",
    ]);
    expect(HOUSE_SECTOR_INDEX.map((sectorIndex) => CORRIDOR_SECTORS[sectorIndex].houseIndex))
      .toEqual([0, 1, 2, 3, 4, 5]);
    // Four distinct angular directions around the circle and 60-degree equivalence.
    expect(new Set(HOUSES.map((_house, index) => HOUSE_CORRIDOR_ANGLES[index])).size).toBe(6);
    expect(HOUSES.map((_house, index) => HOUSE_VERTEX_ANGLES[index])).toEqual([
      300, 0, 60, 120, 180, 240,
    ]);
    expect(SECTOR_GEOMETRIES).toHaveLength(6);
    expect(SECTOR_GEOMETRIES.map(({ rotationDegrees }) => rotationDegrees)).toEqual([
      0, 60, 120, 180, 240, 300,
    ]);
    expect(SECTOR_ORIENTATIONS).toHaveLength(6);
    expect(HOUSE_CORRIDOR_GEOMETRY).toHaveLength(6);
  });

  it("keeps six house wedges and six central triangles meeting exactly at the centre", () => {
    expect(HOUSE_GEOMETRIES).toHaveLength(6);
    expect(HOUSE_GEOMETRIES.every((house) => house.polygon.length === 4 && house.slots.length === 4)).toBe(true);
    expect(new Set(HOUSE_GEOMETRIES.flatMap(({ slots }) => slots.map(({ x, y }) => `${x}:${y}`))).size).toBe(24);
    expect(CENTRAL_TRIANGLE_POLYGONS).toHaveLength(6);
    expect(CENTRAL_TRIANGLE_POLYGONS.every((triangle) => triangle[0] === BOARD_CENTER)).toBe(true);

    const gridTriangles = CORRIDOR_SECTORS.map((sector) => sector.centralTriangle);
    for (let index = 0; index < 6; index += 1) {
      const triangle = gridTriangles[index];
      const next = gridTriangles[(index + 1) % 6];
      expect(triangle[0]).toEqual(BOARD_CENTER);
      expect(distance(triangle[2], next[1])).toBeLessThan(0.01);
      expect(triangle[1]).not.toEqual(triangle[2]);
    }
    // The six central triangles exactly partition the central hexagon around the centre.
    for (let index = 0; index < 6; index += 1) {
      const triangle = gridTriangles[index];
      expect(distance(triangle[1], BOARD_CENTER)).toBeCloseTo(
        Math.hypot(CENTRAL_TRIANGLE_RADIUS, CORRIDOR_WIDTH / 2),
        1,
      );
    }
    const polygonArea = (polygon: readonly Point[]) =>
      Math.abs(
        polygon.reduce((area, point, pointIndex) => {
          const next = polygon[(pointIndex + 1) % polygon.length];
          return area + point.x * next.y - next.x * point.y;
        }, 0),
      ) / 2;
    const baseHexagon = gridTriangles.map((triangle) => triangle[1]);
    const triangleAreaSum = gridTriangles.reduce(
      (sum, triangle) => sum + polygonArea(triangle),
      0,
    );
    expect(triangleAreaSum).toBeCloseTo(polygonArea(baseHexagon), 1);
    expect(new Set(baseHexagon.map(({ x, y }) => `${x}:${y}`)).size).toBe(6);
  });

  it("maps all 60 track positions and six private lanes to unique corridor coordinates", () => {
    expect(MAIN_TRACK_COORDINATES).toHaveLength(60);
    expect(new Set(MAIN_TRACK_COORDINATES.map(({ x, y }) => `${x}:${y}`)).size).toBe(60);
    expect(new Set(MAIN_TRACK_ANGLES.map((angle) => Math.round(angle) % 360)).size).toBe(6);
    expect(new Set(MAIN_TRACK_CORRIDORS).size).toBe(6);
    expect(MAIN_TRACK_CELL_GEOMETRY).toHaveLength(60);
    expect(MAIN_TRACK_CELL_GEOMETRY.every(({ row, column }) => row >= 1 && row <= 5 && (column === 0 || column === 2))).toBe(true);
    expect(new Set(
      MAIN_TRACK_CELL_GEOMETRY.map(({ corridorHouseIndex, row, column }) =>
        `${corridorHouseIndex}:${row}:${column}`),
    ).size).toBe(60);
    for (const house of HOUSES) {
      const geometry = HOUSE_CORRIDOR_GEOMETRY[house.index];
      expect(house.startCell).toBe(house.index * 10);
      expect(house.gatewayCell).toBe((house.startCell + 59) % 60);
      expect(geometry.routeCells).toHaveLength(10);
      expect(geometry.routeCells).toContain(house.gatewayCell);
      expect(geometry.routeCells).toContain(house.startCell);
      expect(geometry.routeCells).toContain((house.startCell + 4) % 60);
    }
    const corridorCells = CORRIDOR_SECTORS.flatMap(({ routeCells }) => routeCells);
    expect(new Set(corridorCells).size).toBe(60);
    expect([...corridorCells].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 60 }, (_, index) => index),
    );
    expect(CORRIDOR_BUFFER_CELLS).toHaveLength(18);
    expect(CORRIDOR_BUFFER_CELLS.every(({ row, kind, logicalCell }) => row === 0 && kind === "buffer" && logicalCell === null)).toBe(true);
    for (const grid of CORRIDOR_GRIDS) {
      expect(grid).toHaveLength(6);
      expect(grid.every((row) => row.length === 3)).toBe(true);
      expect(grid.slice(1).flatMap((row) => row.filter(({ kind }) => kind === "track"))).toHaveLength(10);
      expect(grid.slice(1).map((row) => row[1]).filter(({ kind }) => kind === "lane")).toHaveLength(5);
      expect(grid[0].every(({ kind }) => kind === "buffer")).toBe(true);
    }
    expect(GATEWAY_COORDINATES).toHaveLength(6);
    HOUSES.forEach((house, index) => {
      expect(GATEWAY_COORDINATES[index]).toEqual(MAIN_TRACK_COORDINATES[house.gatewayCell]);
      const grid = CORRIDOR_GRIDS[index];
      const gatewayCell = grid[1][0];
      expect(gatewayCell.kind).toBe("track");
      expect(gatewayCell.logicalCell).toBe(house.gatewayCell);
      const startCell = grid[1][2];
      expect(startCell.logicalCell).toBe(house.startCell);
      const lastCellInCorridor = grid[5][2];
      expect(lastCellInCorridor.logicalCell).toBe((house.startCell + 4) % 60);
      // The +5 safe cell starts the next clockwise corridor at its inner corner.
      const nextHouseIndex = (house.index + 1) % HOUSES.length;
      const nextGrid = CORRIDOR_GRIDS[nextHouseIndex];
      expect(nextGrid[5][0].logicalCell).toBe((house.startCell + 5) % 60);
    });
    expect(HOME_LANE_COORDINATES).toHaveLength(6);
    HOME_LANE_COORDINATES.forEach((lane, houseIndex) => {
      expect(lane).toHaveLength(HOME_LANE_LENGTH);
      expect(lane).toHaveLength(6);
      expect(distance(lane[0], GATEWAY_COORDINATES[houseIndex])).toBeCloseTo(CELL_SIZE, 2);
      for (let laneIndex = 1; laneIndex < 5; laneIndex += 1) {
        expect(distance(lane[laneIndex - 1], lane[laneIndex])).toBeCloseTo(CELL_SIZE, 2);
      }
      expect(distance(lane[4], BOARD_CENTER)).toBeGreaterThan(distance(lane[5], BOARD_CENTER));
      expect(distance(lane[5], BOARD_CENTER)).toBeLessThan(CENTRAL_TRIANGLE_RADIUS);
      expect(pointInTriangle(lane[5], CENTRAL_TRIANGLE_POLYGONS[houseIndex])).toBe(true);
      // Lane 0 is adjacent both to this house's gateway and start cell in its corridor.
      const grid = CORRIDOR_GRIDS[houseIndex];
      expect(distance(lane[0], grid[1][1].center)).toBe(0);
      expect(distance(lane[4], grid[5][1].center)).toBe(0);
    });
    const allLaneCentres = HOME_LANE_COORDINATES.flat();
    expect(new Set(allLaneCentres.map(({ x, y }) => `${x}:${y}`)).size).toBe(36);
  });

  it("advances consecutive cells clockwise through the corridors without long jumps", () => {
    const geometry = MAIN_TRACK_CELL_GEOMETRY;
    let cornerTurns = 0;
    let laneCrossings = 0;
    for (let cell = 0; cell < 60; cell += 1) {
      const current = geometry[cell];
      const next = geometry[(cell + 1) % 60];
      const step = distance(current.center, next.center);
      expect(step).toBeLessThanOrEqual(2 * CELL_SIZE + 0.2);
      if (step > CELL_SIZE + 0.2) {
        if (Math.abs(step - 2 * CELL_SIZE) < 0.2) {
          expect(current.column).toBe(0);
          expect(next.column).toBe(2);
          expect(current.row).toBe(1);
          expect(next.row).toBe(1);
          expect(next.corridorHouseIndex).toBe(current.corridorHouseIndex);
          laneCrossings += 1;
        } else {
          expect(current.row).toBe(5);
          expect(next.row).toBe(5);
          expect(current.column).toBe(2);
          expect(next.column).toBe(0);
          expect(next.corridorHouseIndex).toBe((current.corridorHouseIndex + 1) % 6);
          cornerTurns += 1;
        }
      } else {
        expect(current.corridorHouseIndex).toBe(next.corridorHouseIndex);
      }
      // Corridor indices never move backwards around the visual ring.
      const corridorDelta = (next.corridorHouseIndex - current.corridorHouseIndex + 6) % 6;
      expect(corridorDelta === 0 || corridorDelta === 1).toBe(true);
    }
    expect(cornerTurns).toBe(6);
    expect(laneCrossings).toBe(6);
  });

  it("defines a connected 60-cell logical cycle and valid corridor-grid neighbours", () => {
    expect(TRACK_ROUTE_NEIGHBOURS.size).toBe(60);
    const visited = new Set<number>([0]);
    const queue = [0];
    while (queue.length > 0) {
      const cell = queue.shift()!;
      const neighbours = TRACK_ROUTE_NEIGHBOURS.get(cell)!;
      expect(neighbours).toHaveLength(2);
      expect(new Set(neighbours).size).toBe(2);
      for (const next of neighbours) {
        expect(TRACK_ROUTE_NEIGHBOURS.get(next)).toContain(cell);
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    expect(visited.size).toBe(60);
    expect(TRACK_GRID_NEIGHBOURS.size).toBe(60);
    for (const [cell, neighbours] of TRACK_GRID_NEIGHBOURS) {
      expect(neighbours).not.toContain(cell);
      expect(neighbours.length).toBeGreaterThanOrEqual(1);
      for (const neighbour of neighbours) {
        expect(TRACK_GRID_NEIGHBOURS.get(neighbour)).toContain(cell);
        expect(distance(MAIN_TRACK_COORDINATES[cell], MAIN_TRACK_COORDINATES[neighbour]))
          .toBeCloseTo(CELL_SIZE, 2);
        const a = MAIN_TRACK_CELL_GEOMETRY[cell];
        const b = MAIN_TRACK_CELL_GEOMETRY[neighbour];
        expect(a.corridorHouseIndex).toBe(b.corridorHouseIndex);
        expect(a.column).toBe(b.column);
        expect(Math.abs(a.row - b.row)).toBe(1);
      }
    }
  });
});
