import { describe, expect, it } from "vitest";
import { HOUSES } from "@/game/board";
import { BOARD_HOUSE_COLOURS, BOARD_PALETTE } from "@/features/game/board/boardPalette";
import { HOUSE_GEOMETRIES } from "@/features/game/board/boardGeometry";

describe("board palette", () => {
  it("defines bright reference artwork colour for every logical house, separate from team hex", () => {
    expect(Object.keys(BOARD_HOUSE_COLOURS).sort()).toEqual(
      HOUSES.map(({ id }) => id).sort(),
    );
    expect(new Set(Object.values(BOARD_HOUSE_COLOURS)).size).toBe(6);
    expect(BOARD_HOUSE_COLOURS.VALKYRIE).toBe("#f30e1f");
    expect(BOARD_HOUSE_COLOURS.DRAKONIS).toBe("#0070fe");
    expect(BOARD_HOUSE_COLOURS.NORTHWOLF).toBe("#04ae3f");
    expect(BOARD_HOUSE_COLOURS.ELDERGROVE).toBe("#fed506");
    expect(BOARD_HOUSE_COLOURS.ARCANUM).toBe("#8f31c7");
    expect(BOARD_HOUSE_COLOURS.IRONCLAD).toBe("#fd7d03");
    expect(BOARD_PALETTE.background).toBe("#fef7ec");
    expect(BOARD_PALETTE.ink).toBe("#000000");
  });

  it("keeps house wedges and base plates tied to logical house identity", () => {
    const houseIdsByVertexAngle = HOUSE_GEOMETRIES.map(({ index, vertexAngle }) => [
      vertexAngle,
      HOUSES[index].id,
    ]);
    expect(houseIdsByVertexAngle).toEqual([
      [300, "VALKYRIE"],
      [0, "DRAKONIS"],
      [60, "NORTHWOLF"],
      [120, "ELDERGROVE"],
      [180, "ARCANUM"],
      [240, "IRONCLAD"],
    ]);
  });
});
