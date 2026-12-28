import { describe, expect, it } from "vitest";
import {
  HOUSES,
  SAFE_CELLS,
  isHomeSafeCell,
  isStartCell,
  isStarCell,
} from "@/game/board";
import { CELL_SIZE } from "@/features/game/board/boardGeometry";
import {
  cellKindForTrackCell,
  computeTokenLayout,
  type CellKind,
  type OccupantInput,
  type TokenLayoutEntry,
} from "@/features/game/board/tokenLayout";

const NATURAL_COIN_SHARE = 0.72;

function coinRadius(entry: TokenLayoutEntry): number {
  return (NATURAL_COIN_SHARE * CELL_SIZE * entry.scale) / 2;
}

function expectInsideCell(entry: TokenLayoutEntry): void {
  const radius = coinRadius(entry);
  const half = CELL_SIZE / 2;
  expect(Math.abs(entry.x) + radius).toBeLessThanOrEqual(half + 1e-6);
  expect(Math.abs(entry.y) + radius).toBeLessThanOrEqual(half + 1e-6);
}

function expectNoOverlap(entries: readonly TokenLayoutEntry[]): void {
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i];
      const b = entries[j];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      expect(distance).toBeGreaterThanOrEqual(coinRadius(a) + coinRadius(b) - 1e-6);
    }
  }
}

function occupant(team: number, index: number): OccupantInput {
  return { tokenId: `team_${team}:token:${index}`, teamId: `team_${team}`, index };
}

function layout(kind: CellKind, tokens: readonly OccupantInput[]): TokenLayoutEntry[] {
  return computeTokenLayout({ cellKind: kind, tokens, cellSize: CELL_SIZE });
}

describe("dynamic token layout", () => {
  it("keeps a single token full-size and centred on every cell kind", () => {
    for (const kind of ["normal", "star", "start", "lane", "finish", "base"] as const) {
      const entries = layout(kind, [occupant(1, 0)]);
      expect(entries).toEqual([
        { tokenId: "team_1:token:0", teamId: "team_1", x: 0, y: 0, scale: 1 },
      ]);
    }
  });

  it("lays out normal 2/3/4 same-team tokens without overlap inside one cell", () => {
    for (const count of [2, 3, 4]) {
      const tokens = Array.from({ length: count }, (_, index) => occupant(1, index));
      const entries = layout("normal", tokens);
      expect(entries).toHaveLength(count);
      expect(entries.every((entry) => entry.scale < 1)).toBe(true);
      expectNoOverlap(entries);
      entries.forEach(expectInsideCell);
    }
  });

  it("arranges all 24 tokens on a shared start/star cell in six team columns without overlap", () => {
    const tokens = Array.from({ length: 24 }, (_, ordinal) =>
      occupant((ordinal % 6) + 1, Math.floor(ordinal / 6)),
    );
    for (const kind of ["start", "star"] as const) {
      const entries = layout(kind, tokens);
      expect(entries).toHaveLength(24);
      expect(new Set(entries.map((entry) => entry.tokenId)).size).toBe(24);
      expect(entries.every((entry) => entry.scale < 1)).toBe(true);
      expectNoOverlap(entries);
      entries.forEach(expectInsideCell);
      for (let team = 1; team <= 6; team += 1) {
        const column = entries.filter((entry) => entry.teamId === `team_${team}`);
        expect(column).toHaveLength(4);
        expect(new Set(column.map((entry) => entry.x)).size).toBe(1);
        expect(new Set(column.map((entry) => entry.y)).size).toBe(4);
      }
      expect(new Set(entries.map((entry) => entry.x)).size).toBe(6);
    }
  });

  it("keeps sparse shared-cell occupants separated and inside their cell", () => {
    const entries = layout("star", [occupant(1, 0), occupant(2, 0), occupant(2, 1)]);
    expect(entries).toHaveLength(3);
    expectNoOverlap(entries);
    entries.forEach(expectInsideCell);
  });

  it("clusters private lane/finish tokens without overlap inside one cell", () => {
    for (const kind of ["lane", "finish"] as const) {
      for (const count of [2, 3, 4]) {
        const tokens = Array.from({ length: count }, (_, index) => occupant(1, index));
        const entries = layout(kind, tokens);
        expect(entries).toHaveLength(count);
        expectNoOverlap(entries);
        entries.forEach(expectInsideCell);
      }
    }
  });

  it("classifies shared start/star cells and keeps home-safe gateways on normal layout", () => {
    const start = HOUSES[0].startCell;
    const star = [...SAFE_CELLS].find((cell) => isStarCell(cell));
    const gateway = HOUSES[0].gatewayCell;
    expect(star).toBeDefined();
    expect(isStartCell(start)).toBe(true);
    expect(isStarCell(star!)).toBe(true);
    expect(isHomeSafeCell(gateway)).toBe(true);
    expect(cellKindForTrackCell(start)).toBe("start");
    expect(cellKindForTrackCell(star!)).toBe("star");
    expect(cellKindForTrackCell(gateway)).toBe("normal");
  });
});
