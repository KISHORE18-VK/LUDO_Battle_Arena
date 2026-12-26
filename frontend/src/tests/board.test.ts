import { describe, expect, it } from "vitest";
import { BALANCED_HOUSES, HOUSES, HOUSE_BY_ID, SAFE_CELLS } from "@/game/board";

describe("logical board catalogue", () => {
  it("matches the adopted backend house slots and stable route contracts", () => {
    expect(HOUSES.map(({ id }) => id)).toEqual([
      "VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM", "IRONCLAD",
    ]);
    expect(HOUSES.map(({ colour }) => colour)).toEqual([
      "Red", "Blue", "Green", "Yellow", "Purple", "Orange",
    ]);
    expect(HOUSES.map(({ startCell, gatewayCell }) => [startCell, gatewayCell])).toEqual([
      [0, 59], [10, 9], [20, 19], [30, 29], [40, 39], [50, 49],
    ]);
    for (const house of HOUSES) expect(HOUSE_BY_ID[house.id]).toBe(house);
  });

  it("preserves the authoritative G-2 safe-cell set", () => {
    expect([...SAFE_CELLS].sort((a, b) => a - b)).toEqual([
      0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55,
    ]);
  });

  it("uses the adopted H-1 balanced house subsets", () => {
    expect(BALANCED_HOUSES[2]).toEqual(["VALKYRIE", "ELDERGROVE"]);
    expect(BALANCED_HOUSES[3]).toEqual(["VALKYRIE", "NORTHWOLF", "ARCANUM"]);
    expect(BALANCED_HOUSES[4]).toEqual([
      "VALKYRIE", "DRAKONIS", "ELDERGROVE", "ARCANUM",
    ]);
    expect(BALANCED_HOUSES[5]).toEqual([
      "VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM",
    ]);
    expect(BALANCED_HOUSES[6]).toEqual(HOUSES.map(({ id }) => id));
  });
});
