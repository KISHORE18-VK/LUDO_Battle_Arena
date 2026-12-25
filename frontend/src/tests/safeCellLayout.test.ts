import { describe, expect, it } from "vitest";
import { HOUSES, SAFE_CELLS } from "@/game/board";
import { MAIN_TRACK_BY_INDEX } from "@/features/game/board/boardLayout";
import { GATEWAY_LAYOUT, SAFE_CELL_LAYOUT } from "@/features/game/board/safeCellLayout";

describe("safe and gateway visual mapping", () => {
  it("maps every authoritative safe cell to that exact track cell coordinate", () => {
    expect(SAFE_CELL_LAYOUT.map(({ cell }) => cell)).toEqual([...SAFE_CELLS].sort((a, b) => a - b));
    for (const marker of SAFE_CELL_LAYOUT) {
      expect(marker.center).toEqual(MAIN_TRACK_BY_INDEX.get(marker.cell)?.center);
    }
  });

  it("provides stars only for safe cells that are not house starts", () => {
    const starCells = SAFE_CELL_LAYOUT.filter((marker) => !marker.isStart).map(({ cell }) => cell);
    expect(starCells).toEqual([5, 15, 25, 35, 45, 55]);
  });

  it("maps one distinct gateway marker to each house's authoritative gateway", () => {
    expect(GATEWAY_LAYOUT).toHaveLength(6);
    expect(GATEWAY_LAYOUT.map(({ cell }) => cell).sort((a, b) => a - b)).toEqual(
      HOUSES.map(({ gatewayCell }) => gatewayCell).sort((a, b) => a - b),
    );
    for (const gateway of GATEWAY_LAYOUT) {
      expect(gateway.center).toEqual(MAIN_TRACK_BY_INDEX.get(gateway.cell)?.center);
      expect(SAFE_CELLS.has(gateway.cell)).toBe(false);
    }
  });
});