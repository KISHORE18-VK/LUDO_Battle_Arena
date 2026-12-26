import { describe, expect, it } from "vitest";
import { HOUSES } from "@/game/board";
import {
  BOARD_CENTER,
  CELL_SIZE,
  CENTRAL_TRIANGLE_POLYGONS,
  CENTRAL_TRIANGLE_RADIUS,
  CORRIDOR_GRIDS,
} from "@/features/game/board/boardGeometry";
import { MAIN_TRACK_BY_INDEX, MAIN_TRACK_LAYOUT } from "@/features/game/board/boardLayout";
import { HOME_LANE_LAYOUT } from "@/features/game/board/homeLaneLayout";

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointInTriangle(point: { x: number; y: number }, triangle: readonly { x: number; y: number }[]): boolean {
  const [a, b, c] = triangle;
  const area = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const total = area(a, b, c);
  const s1 = area(point, a, b);
  const s2 = area(point, b, c);
  const s3 = area(point, c, a);
  const signOk = (s1 <= 0 && s2 <= 0 && s3 <= 0) || (s1 >= 0 && s2 >= 0 && s3 >= 0);
  return signOk && Math.abs(Math.abs(s1) + Math.abs(s2) + Math.abs(s3) - Math.abs(total)) < 1;
}

describe("main-track corridor layout", () => {
  it("maps every logical cell 0..59 exactly once", () => {
    expect(MAIN_TRACK_LAYOUT).toHaveLength(60);
    expect(MAIN_TRACK_LAYOUT.map(({ cell }) => cell)).toEqual(
      Array.from({ length: 60 }, (_, i) => i),
    );
    expect(MAIN_TRACK_BY_INDEX.size).toBe(60);
    expect(new Set(MAIN_TRACK_LAYOUT.map(({ coordinate }) => `${coordinate.column}:${coordinate.row}`)).size).toBe(60);
    expect(new Set(MAIN_TRACK_LAYOUT.map(({ center }) => `${center.x}:${center.y}`)).size).toBe(60);
    expect(new Set(MAIN_TRACK_LAYOUT.map(({ corridor, row, column }) => `${corridor}:${row}:${column}`)).size).toBe(60);
  });

  it("groups ten logical cells per sector and ten physical cells per 3-lane corridor", () => {
    HOUSES.forEach((house, sector) => {
      const cells = MAIN_TRACK_LAYOUT.filter((cell) => cell.sector === sector);
      expect(cells).toHaveLength(10);
      expect(cells.map(({ cell }) => cell)).toEqual(
        Array.from({ length: 10 }, (_, i) => house.startCell + i),
      );
      expect(cells.every((cell) => cell.houseId === house.id)).toBe(true);
    });

    HOUSES.forEach((house, corridorIndex) => {
      const cells = MAIN_TRACK_LAYOUT.filter((cell) => cell.corridor === corridorIndex);
      expect(cells).toHaveLength(10);
      expect(new Set(cells.map(({ row, column }) => `${row}:${column}`)).size).toBe(10);
      expect(cells.every(({ row, column }) => row >= 1 && row <= 5 && (column === 0 || column === 2))).toBe(true);
      expect(cells.every(({ angle }) => angle === cells[0].angle)).toBe(true);
      const grid = CORRIDOR_GRIDS[corridorIndex];
      const gridTrackCells = grid.slice(1).flatMap((row) => [row[0], row[2]]);
      expect(new Set(gridTrackCells.map(({ logicalCell }) => logicalCell))).toEqual(
        new Set(cells.map(({ cell }) => cell)),
      );
      // The corridor holds start_h-5..start_h+4: it ends at the house's
      // gateway and starts with the previous house's +5 safe cell.
      expect(MAIN_TRACK_LAYOUT[house.gatewayCell].corridor).toBe(corridorIndex);
      expect(MAIN_TRACK_LAYOUT[house.gatewayCell].row).toBe(1);
      expect(MAIN_TRACK_LAYOUT[house.gatewayCell].column).toBe(0);
      expect(MAIN_TRACK_LAYOUT[house.startCell].corridor).toBe(corridorIndex);
      expect(MAIN_TRACK_LAYOUT[house.startCell].row).toBe(1);
      expect(MAIN_TRACK_LAYOUT[house.startCell].column).toBe(2);
      expect(MAIN_TRACK_LAYOUT[(house.startCell + 4) % 60].corridor).toBe(corridorIndex);
      expect(MAIN_TRACK_LAYOUT[(house.startCell + 4) % 60].row).toBe(5);
      expect(MAIN_TRACK_LAYOUT[(house.startCell + 4) % 60].column).toBe(2);
      expect(MAIN_TRACK_LAYOUT[(house.startCell + 5) % 60].corridor).toBe((corridorIndex + 1) % 6);
      expect(MAIN_TRACK_LAYOUT[(house.startCell + 5) % 60].row).toBe(5);
      expect(MAIN_TRACK_LAYOUT[(house.startCell + 5) % 60].column).toBe(0);
    });
  });

  it("moves clockwise one corridor at a time with no cross-board jumps", () => {
    for (let cell = 0; cell < 60; cell += 1) {
      const current = MAIN_TRACK_LAYOUT[cell];
      const next = MAIN_TRACK_LAYOUT[(cell + 1) % 60];
      expect(distance(current.center, next.center)).toBeLessThanOrEqual(2 * CELL_SIZE + 0.2);
      const delta = (next.corridor - current.corridor + 6) % 6;
      expect(delta === 0 || delta === 1).toBe(true);
      if (next.corridor === current.corridor && distance(current.center, next.center) < 2 * CELL_SIZE - 0.2) {
        expect(distance(current.center, next.center)).toBeCloseTo(CELL_SIZE, 1);
      }
    }
  });

  it("keeps every corridor at uniform dimensions with three lanes", () => {
    const angles = new Set<number>();
    HOUSES.forEach((_house, corridorIndex) => {
      const cells = MAIN_TRACK_LAYOUT.filter((cell) => cell.corridor === corridorIndex);
      angles.add(cells[0].angle);
      const grid = CORRIDOR_GRIDS[corridorIndex];
      for (const cell of cells) {
        expect(distance(cell.center, grid[cell.row][cell.column].center)).toBe(0);
      }
      expect(grid).toHaveLength(6);
      expect(grid.every((row) => row.length === 3)).toBe(true);
      expect(grid[0].every(({ kind }) => kind === "buffer")).toBe(true);
      for (let row = 1; row < 6; row += 1) {
        expect(grid[row][0].kind).toBe("track");
        expect(grid[row][1].kind).toBe("lane");
        expect(grid[row][2].kind).toBe("track");
        expect(distance(grid[row][0].center, grid[row][1].center)).toBeCloseTo(CELL_SIZE, 2);
        expect(distance(grid[row][1].center, grid[row][2].center)).toBeCloseTo(CELL_SIZE, 2);
      }
      for (let row = 1; row < 5; row += 1) {
        for (let column = 0; column < 3; column += 1) {
          expect(distance(grid[row][column].center, grid[row + 1][column].center)).toBeCloseTo(CELL_SIZE, 2);
        }
      }
    });
    expect(angles.size).toBe(6);
  });

  it("places each private lane at its own gateway and connects inward to the central triangle", () => {
    expect(HOME_LANE_LAYOUT).toHaveLength(6);
    HOUSES.forEach((house, houseIndex) => {
      const lane = HOME_LANE_LAYOUT[houseIndex];
      expect(lane).toHaveLength(6);
      expect(lane.map(({ laneIndex }) => laneIndex)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(lane.map(({ progress }) => progress)).toEqual([60, 61, 62, 63, 64, 65]);
      expect(lane.map(({ isFinish }) => isFinish)).toEqual([false, false, false, false, false, true]);
      expect(lane.every(({ houseId }) => houseId === house.id)).toBe(true);
      expect(lane.every(({ angle }) => angle === lane[0].angle)).toBe(true);
      const gateway = MAIN_TRACK_LAYOUT[house.gatewayCell];
      expect(gateway.corridor).toBe(houseIndex);
      expect(distance(gateway.center, lane[0].center)).toBeCloseTo(CELL_SIZE, 2);
      const grid = CORRIDOR_GRIDS[houseIndex];
      for (let index = 0; index < 5; index += 1) {
        expect(distance(lane[index].center, grid[index + 1][1].center)).toBe(0);
        if (index > 0) {
          expect(distance(lane[index - 1].center, lane[index].center)).toBeCloseTo(CELL_SIZE, 2);
        }
      }
      // The finish is the centroid of this house's own central triangle.
      expect(pointInTriangle(lane[5].center, CENTRAL_TRIANGLE_POLYGONS[houseIndex])).toBe(true);
      expect(distance(lane[5].center, BOARD_CENTER)).toBeLessThan(CENTRAL_TRIANGLE_RADIUS);
      expect(distance(lane[4].center, BOARD_CENTER)).toBeGreaterThan(distance(lane[5].center, BOARD_CENTER));
      expect(distance(lane[4].center, lane[5].center)).toBeGreaterThan(0);
      expect(distance(lane[4].center, lane[5].center)).toBeLessThan(2 * CELL_SIZE);
    });
    const allLaneCentres = HOME_LANE_LAYOUT.flat().map(({ center }) => `${center.x}:${center.y}`);
    expect(new Set(allLaneCentres).size).toBe(36);
  });
});
