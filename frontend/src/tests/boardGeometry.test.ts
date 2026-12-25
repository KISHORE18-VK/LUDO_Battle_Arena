import { describe, expect, it } from "vitest";
import {
  BOARD_CENTER,
  BOARD_SIZE,
  CENTRAL_HEX_VERTICES,
  CENTRAL_TRIANGLE_POLYGONS,
  HOUSE_GEOMETRIES,
  OUTER_HEX_VERTICES,
  SECTOR_GEOMETRIES,
  TRACK_CELL_SIZE,
  TRACK_VERTICES,
} from "@/features/game/board/boardGeometry";

describe("board geometry", () => {
  it("uses a normalized square viewBox and a six-vertex outer boundary", () => {
    expect(BOARD_SIZE).toBe(600);
    expect(BOARD_CENTER).toEqual({ x: 300, y: 300 });
    expect(OUTER_HEX_VERTICES).toHaveLength(6);
    expect(OUTER_HEX_VERTICES.every(({ x, y }) => x >= 0 && x <= BOARD_SIZE && y >= 0 && y <= BOARD_SIZE)).toBe(true);
  });

  it("defines six straight ten-cell sectors on the square-cell circuit", () => {
    expect(SECTOR_GEOMETRIES).toHaveLength(6);
    expect(TRACK_VERTICES).toHaveLength(6);
    expect(TRACK_CELL_SIZE).toBeGreaterThan(0);
    SECTOR_GEOMETRIES.forEach((sector, index) => {
      expect(sector.index).toBe(index);
      expect(sector.startCell).toBe(index * 10);
      expect(sector.endCell).toBe(index * 10 + 9);
      expect(Number.isFinite(sector.angle)).toBe(true);
    });
  });

  it("keeps six house triangles and six central triangles meeting at the centre hexagon", () => {
    expect(HOUSE_GEOMETRIES).toHaveLength(6);
    expect(HOUSE_GEOMETRIES.every((house) => house.polygon.length === 3 && house.slots.length === 4)).toBe(true);
    expect(CENTRAL_TRIANGLE_POLYGONS).toHaveLength(6);
    expect(CENTRAL_TRIANGLE_POLYGONS.every((triangle) => triangle[0] === BOARD_CENTER)).toBe(true);
    expect(CENTRAL_HEX_VERTICES).toHaveLength(6);
  });
});