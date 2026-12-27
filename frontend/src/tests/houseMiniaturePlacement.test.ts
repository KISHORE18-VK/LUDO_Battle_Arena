import { describe, expect, it } from "vitest";
import { HOUSE_GEOMETRIES, HOUSE_SLOT_RADIUS } from "@/features/game/board/boardGeometry";
import { calculateHouseMiniaturePlacement } from "@/animations/coins/utils/houseMiniaturePlacement";

describe("house miniature placement", () => {
  it("derives four safe, distinct perimeter anchors for every house polygon", () => {
    for (const house of HOUSE_GEOMETRIES) {
      const placement = calculateHouseMiniaturePlacement(house.polygon, { coinRadius: HOUSE_SLOT_RADIUS });
      expect(placement.coinAnchors).toHaveLength(4);
      expect(new Set(placement.coinAnchors.map(({ x, y }) => `${x.toFixed(2)}:${y.toFixed(2)}`)).size).toBe(4);
      expect(placement.maxFootprintRadius).toBeGreaterThan(0);
      for (const anchor of placement.coinAnchors) {
        expect(Math.hypot(anchor.x - placement.center.x, anchor.y - placement.center.y))
          .toBeGreaterThan(HOUSE_SLOT_RADIUS + 4 + placement.maxFootprintRadius - 0.01);
      }
    }
  });

  it("rejects invalid dimensions and polygons without a safe center", () => {
    expect(() => calculateHouseMiniaturePlacement([], { coinRadius: 10 })).toThrow(/requires a polygon/);
    expect(() => calculateHouseMiniaturePlacement(
      [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
      { coinRadius: 30 },
    )).toThrow(/safely contain/);
  });
});
