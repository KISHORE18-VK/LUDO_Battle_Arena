import { describe, expect, it } from "vitest";
import { HOUSES } from "@/game/board";
import { CELL_SIZE } from "@/features/game/board/boardGeometry";
import { MAIN_TRACK_BY_INDEX, MAIN_TRACK_LAYOUT } from "@/features/game/board/boardLayout";
import { HOME_LANE_LAYOUT } from "@/features/game/board/homeLaneLayout";

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

describe("main-track grid layout", () => {
  it("maps every logical cell 0..59 exactly once", () => {
    expect(MAIN_TRACK_LAYOUT).toHaveLength(60);
    expect(MAIN_TRACK_LAYOUT.map(({ cell }) => cell)).toEqual(Array.from({ length: 60 }, (_, i) => i));
    expect(MAIN_TRACK_BY_INDEX.size).toBe(60);
    expect(new Set(MAIN_TRACK_LAYOUT.map(({ coordinate }) => `${coordinate.column}:${coordinate.row}`)).size).toBe(60);
  });

  it("has ten consecutive cells per sector, with each sector on one straight grid side", () => {
    HOUSES.forEach((house, sector) => {
      const cells = MAIN_TRACK_LAYOUT.filter((cell) => cell.sector === sector);
      expect(cells).toHaveLength(10);
      expect(cells.map(({ cell }) => cell)).toEqual(Array.from({ length: 10 }, (_, i) => house.startCell + i));
      for (let index = 1; index < cells.length; index += 1) {
        expect(distance(cells[index - 1].center, cells[index].center)).toBeCloseTo(CELL_SIZE, 1);
      }
      expect(cells.every((cell) => cell.houseId === house.id)).toBe(true);
    });
  });

  it("keeps the whole clockwise route connected across sector corners", () => {
    for (let cell = 0; cell < 60; cell += 1) {
      const current = MAIN_TRACK_LAYOUT[cell].center;
      const next = MAIN_TRACK_LAYOUT[(cell + 1) % 60].center;
      expect(distance(current, next)).toBeLessThanOrEqual(CELL_SIZE + 0.2);
    }
  });

  it("places each lane at its house gateway, with five intermediate cells and a finish", () => {
    expect(HOME_LANE_LAYOUT).toHaveLength(6);
    HOUSES.forEach((house, houseIndex) => {
      const lane = HOME_LANE_LAYOUT[houseIndex];
      expect(lane).toHaveLength(6);
      expect(lane.map(({ laneIndex }) => laneIndex)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(lane.map(({ progress }) => progress)).toEqual([60, 61, 62, 63, 64, 65]);
      expect(lane.map(({ isFinish }) => isFinish)).toEqual([false, false, false, false, false, true]);
      expect(lane.every(({ houseId }) => houseId === house.id)).toBe(true);
      expect(distance(MAIN_TRACK_LAYOUT[house.gatewayCell].center, lane[0].center)).toBeCloseTo(CELL_SIZE, 1);
      for (let index = 1; index < lane.length; index += 1) {
        expect(distance(lane[index - 1].center, lane[index].center)).toBeCloseTo(CELL_SIZE, 1);
      }
    });
  });
});