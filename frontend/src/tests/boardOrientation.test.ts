/* Pure viewer-anchored board orientation math, identity resolution and visual
 * anchor helpers. No React or rendering here: every helper is deterministic
 * and must leave canonical 0-degree geometry untouched. */

import { describe, expect, it } from "vitest";
import {
  BOARD_CENTER,
  HOUSE_CORRIDOR_ANGLES,
  HOUSE_GEOMETRIES,
  HOUSE_SLOT_RADIUS,
  type Point,
} from "@/features/game/board/boardGeometry";
import { trackCellAt } from "@/features/game/board/boardLayout";
import { laneCellAt } from "@/features/game/board/homeLaneLayout";
import { calculateHouseMiniaturePlacement } from "@/animations/coins/utils/houseMiniaturePlacement";
import {
  ORIENTATION_STEP_DEGREES,
  VIEWER_BOTTOM_AXIS_DEGREES,
  invertBoardRotation,
  isValidHouseIndex,
  logicalCellVisualPoint,
  normalizeDegrees,
  resolveBoardOrientation,
  resolveViewerHouseIndex,
  rotateBoardOffset,
  rotateBoardPoint,
  rotateBoardPoints,
  rotateBoardPolygon,
  rotationDegreesForHouse,
  sectorShiftForHouse,
  visualBaseSlot,
  visualHousePolygon,
  visualLaneCellCenter,
  type OrientationTeamLike,
} from "@/features/game/board/boardOrientation";

const HOUSE_INDICES = [0, 1, 2, 3, 4, 5] as const;

function expectedRotation(houseIndex: number): number {
  return ((VIEWER_BOTTOM_AXIS_DEGREES - HOUSE_CORRIDOR_ANGLES[houseIndex]) % 360 + 360) % 360;
}

function polarBoardPoint(angleDegrees: number, distance = 200): Point {
  const radians = (angleDegrees * Math.PI) / 180;
  return {
    x: BOARD_CENTER.x + Math.cos(radians) * distance,
    y: BOARD_CENTER.y + Math.sin(radians) * distance,
  };
}

describe("board orientation angles", () => {
  it("normalizes finite angles into [0, 360) and guards invalid input", () => {
    expect(normalizeDegrees(0)).toBe(0);
    expect(normalizeDegrees(360)).toBe(0);
    expect(normalizeDegrees(720)).toBe(0);
    expect(normalizeDegrees(-60)).toBe(300);
    expect(normalizeDegrees(-360)).toBe(0);
    expect(normalizeDegrees(450)).toBe(90);
    expect(normalizeDegrees(-0)).toBe(0);
    expect(normalizeDegrees(Number.NaN)).toBe(0);
    expect(normalizeDegrees(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeDegrees(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it("validates logical house indices 0..5 only", () => {
    for (const index of HOUSE_INDICES) expect(isValidHouseIndex(index)).toBe(true);
    for (const invalid of [-1, 6, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "0", null, undefined]) {
      expect(isValidHouseIndex(invalid)).toBe(false);
    }
  });

  it("derives the 60-degree rotation that puts every house at the bottom axis", () => {
    expect(HOUSE_CORRIDOR_ANGLES).toEqual([270, 330, 30, 90, 150, 210]);
    expect(VIEWER_BOTTOM_AXIS_DEGREES).toBe(90);
    expect(ORIENTATION_STEP_DEGREES).toBe(60);
    expect(HOUSE_INDICES.map((index) => rotationDegreesForHouse(index))).toEqual([
      180, 120, 60, 0, 300, 240,
    ]);

    for (const index of HOUSE_INDICES) {
      const rotation = rotationDegreesForHouse(index);
      expect(rotation % ORIENTATION_STEP_DEGREES).toBe(0);
      expect(rotation).toBe(expectedRotation(index));
      expect(sectorShiftForHouse(index)).toBe(rotation / ORIENTATION_STEP_DEGREES);

      // The canonical corridor axis of every house rotates onto the 90-degree
      // bottom axis in SVG space.
      const before = polarBoardPoint(HOUSE_CORRIDOR_ANGLES[index]);
      const after = rotateBoardPoint(before, rotation);
      expect(after.x).toBeCloseTo(BOARD_CENTER.x, 4);
      expect(after.y).toBeCloseTo(BOARD_CENTER.y + 200, 4);
    }
  });

  it("treats the canonical bottom house as 0 degrees and invalid houses as canonical", () => {
    expect(rotationDegreesForHouse(3)).toBe(0);
    expect(sectorShiftForHouse(3)).toBe(0);
    for (const invalid of [null, undefined, -1, 6, 2.5, Number.NaN]) {
      expect(rotationDegreesForHouse(invalid as number | null | undefined)).toBe(0);
      expect(sectorShiftForHouse(invalid as number | null | undefined)).toBe(0);
    }
  });

  it("inverts rotations cleanly", () => {
    expect(invertBoardRotation(0)).toBe(0);
    expect(invertBoardRotation(60)).toBe(300);
    expect(invertBoardRotation(180)).toBe(180);
    expect(invertBoardRotation(300)).toBe(60);
    expect(invertBoardRotation(Number.NaN)).toBe(0);
  });
});

describe("rigid board-space coordinate transforms", () => {
  it("returns exact canonical coordinates at 0 degrees", () => {
    const point = { x: 123.456, y: 78.9 };
    expect(rotateBoardPoint(point, 0)).toEqual(point);
    expect(rotateBoardPoint(point, 360)).toEqual(point);
    expect(rotateBoardPoints([point], 0)).toEqual([point]);
    expect(rotateBoardOffset(point, 0)).toEqual(point);

    const polygon = HOUSE_GEOMETRIES[0].polygon;
    expect(rotateBoardPolygon(polygon, 0)).toBe(polygon);
  });

  it("rotates points rigidly around the exact board centre", () => {
    expect(rotateBoardPoint(BOARD_CENTER, 60)).toEqual(BOARD_CENTER);
    expect(rotateBoardPoint(BOARD_CENTER, 180)).toEqual(BOARD_CENTER);
    expect(rotateBoardPoint({ x: 300, y: 100 }, 180)).toEqual({ x: 300, y: 500 });
    expect(rotateBoardPoint({ x: 500, y: 300 }, 90)).toEqual({ x: 300, y: 500 });

    const rotated = rotateBoardPoint({ x: 300, y: 100 }, 60);
    expect(rotated.x).toBeCloseTo(300 + 200 * (Math.sqrt(3) / 2), 5);
    expect(rotated.y).toBeCloseTo(200, 5);
    expect(
      rotateBoardPoints([{ x: 300, y: 100 }, { x: 500, y: 300 }], 180),
    ).toEqual([{ x: 300, y: 500 }, { x: 100, y: 300 }]);
  });

  it("rotates polygons and unpivoted offsets without modifying the inputs", () => {
    const polygon = HOUSE_GEOMETRIES[0].polygon;
    const snapshot = polygon.map((point) => ({ ...point }));
    const rotated = rotateBoardPolygon(polygon, 120);
    expect(rotated).toEqual(
      polygon.map((point) => rotateBoardPoint(point, 120)),
    );
    expect(polygon).toEqual(snapshot);

    const offset = rotateBoardOffset({ x: 10, y: 0 }, 60);
    expect(offset.x).toBeCloseTo(5, 5);
    expect(offset.y).toBeCloseTo(10 * (Math.sqrt(3) / 2), 5);
    expect(rotateBoardOffset({ x: 10, y: 0 }, 180)).toEqual({ x: -10, y: 0 });
  });
});

describe("viewer house resolution", () => {
  const teams: OrientationTeamLike[] = [
    {
      id: "team_1",
      house_index: 0,
      players: [{ id: "player-host" }, { id: "player-2" }],
    },
    {
      id: "team_2",
      house_index: 1,
      players: [{ id: "player-4" }],
    },
    {
      id: "team_3",
      house_index: 2,
      seats: [{ player_id: "player-seated" }],
    },
  ];

  it("resolves online viewers from team players, team seats and match players", () => {
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: "player-host" })).toBe(0);
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: "player-4" })).toBe(1);
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: "player-seated" })).toBe(2);

    const seatOnlyTeam: OrientationTeamLike = { id: "team_4", house_index: 4 };
    expect(
      resolveViewerHouseIndex({
        teams: [...teams, seatOnlyTeam],
        players: [{ player_id: "player-9", team_id: "team_4" }, { id: "player-10", team_id: "team_4" }],
        viewerPlayerId: "player-9",
      }),
    ).toBe(4);
    expect(
      resolveViewerHouseIndex({
        teams: [...teams, seatOnlyTeam],
        players: [{ id: "player-10", team_id: "team_4" }],
        viewerPlayerId: "player-10",
      }),
    ).toBe(4);
  });

  it("falls back to canonical orientation for spectators, missing ids and invalid data", () => {
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: null })).toBeNull();
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: undefined })).toBeNull();
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: "" })).toBeNull();
    expect(resolveViewerHouseIndex({ teams, viewerPlayerId: "spectator-1" })).toBeNull();
    expect(resolveViewerHouseIndex({})).toBeNull();

    // Match-seat fallback pointing at a team with an invalid house index must
    // not produce NaN or an out-of-range anchor.
    expect(
      resolveViewerHouseIndex({
        teams: [{ id: "team_bad", house_index: 99, players: [{ id: "player-bad" }] }],
        viewerPlayerId: "player-bad",
      }),
    ).toBeNull();
    expect(
      resolveViewerHouseIndex({
        teams: [{ id: "team_bad", house_index: Number.NaN }],
        players: [{ player_id: "player-bad", team_id: "team_bad" }],
        viewerPlayerId: "player-bad",
      }),
    ).toBeNull();
  });

  it("resolves offline viewers from the chosen/primary local house only in local mode", () => {
    expect(
      resolveViewerHouseIndex({ teams, localMode: true, localHouseIndex: 5 }),
    ).toBe(5);
    expect(
      resolveViewerHouseIndex({
        teams: [{ id: "team_1", house_index: 1 }],
        localMode: true,
      }),
    ).toBe(1);
    // Multi-team hot-seat without an explicit chosen house stays canonical.
    expect(resolveViewerHouseIndex({ teams, localMode: true })).toBeNull();
    expect(
      resolveViewerHouseIndex({ teams, localMode: true, localHouseIndex: 99 }),
    ).toBeNull();
    // Online mode never trusts a stray localHouseIndex hint.
    expect(
      resolveViewerHouseIndex({
        teams,
        localMode: false,
        localHouseIndex: 5,
        viewerPlayerId: "player-4",
      }),
    ).toBe(1);
    expect(
      resolveViewerHouseIndex({ teams, localMode: false, localHouseIndex: 5 }),
    ).toBeNull();
  });

  it("combines identity resolution with the derived rotation", () => {
    expect(resolveBoardOrientation({ teams, viewerPlayerId: "player-host" })).toEqual({
      viewerHouseIndex: 0,
      rotationDegrees: 180,
    });
    expect(resolveBoardOrientation({ teams, viewerPlayerId: "player-4" })).toEqual({
      viewerHouseIndex: 1,
      rotationDegrees: 120,
    });
    expect(resolveBoardOrientation({ teams, viewerPlayerId: "spectator" })).toEqual({
      viewerHouseIndex: null,
      rotationDegrees: 0,
    });
    expect(
      resolveBoardOrientation({ teams, localMode: true, localHouseIndex: 4 }),
    ).toEqual({ viewerHouseIndex: 4, rotationDegrees: 300 });
  });
});

describe("shared logical-to-visual anchors", () => {
  const rotations = [0, 60, 120, 180, 240, 300];

  it("keeps canonical track/lane/base/house visuals unchanged at 0 degrees", () => {
    expect(logicalCellVisualPoint(0)).toEqual(trackCellAt(0).center);
    expect(logicalCellVisualPoint(41, 0)).toEqual(trackCellAt(41).center);
    expect(visualLaneCellCenter(2, 3)).toEqual(laneCellAt(2, 3).center);
    expect(visualBaseSlot(1, 2)).toEqual(HOUSE_GEOMETRIES[1].slots[2]);
    expect(visualHousePolygon(4)).toBe(HOUSE_GEOMETRIES[4].polygon);
  });

  it("rotates every anchor by the same rigid transform", () => {
    for (const rotation of rotations) {
      expect(logicalCellVisualPoint(7, rotation)).toEqual(
        rotateBoardPoint(trackCellAt(7).center, rotation),
      );
      expect(visualLaneCellCenter(3, 4, rotation)).toEqual(
        rotateBoardPoint(laneCellAt(3, 4).center, rotation),
      );
      expect(visualBaseSlot(5, 1, rotation)).toEqual(
        rotateBoardPoint(HOUSE_GEOMETRIES[5].slots[1], rotation),
      );
      expect(visualHousePolygon(2, rotation)).toEqual(
        rotateBoardPolygon(HOUSE_GEOMETRIES[2].polygon, rotation),
      );
    }
  });

  it("rotates house miniature placement and biome footprint around the same centre", () => {
    const options = { coinRadius: HOUSE_SLOT_RADIUS };
    for (const houseIndex of HOUSE_INDICES) {
      const canonical = calculateHouseMiniaturePlacement(
        HOUSE_GEOMETRIES[houseIndex].polygon,
        options,
      );
      for (const rotation of rotations) {
        const rotated = calculateHouseMiniaturePlacement(
          visualHousePolygon(houseIndex, rotation),
          options,
        );
        const expectedCenter = rotateBoardPoint(canonical.center, rotation);
        expect(rotated.center.x).toBeCloseTo(expectedCenter.x, 4);
        expect(rotated.center.y).toBeCloseTo(expectedCenter.y, 4);
        expect(rotated.maxFootprintRadius).toBeCloseTo(
          canonical.maxFootprintRadius,
          4,
        );
      }
    }
  });
});
