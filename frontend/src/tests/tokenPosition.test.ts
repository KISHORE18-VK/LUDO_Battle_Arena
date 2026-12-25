import { describe, expect, it } from "vitest";
import type { TokenView } from "@/types";
import { HOUSE_GEOMETRIES } from "@/features/game/board/boardGeometry";
import { laneCellAt } from "@/features/game/board/homeLaneLayout";
import { trackCellAt } from "@/features/game/board/boardLayout";
import { stackOffset, tokenPosition } from "@/features/game/board/tokenPosition";

function token(patch: Partial<TokenView> = {}): TokenView {
  return {
    id: "team:token:0",
    index: 0,
    team_id: "team",
    state: "BASE",
    progress: null,
    cell: null,
    ...patch,
  };
}

describe("token visual positions", () => {
  it("uses the four exact house-base slots", () => {
    const slots = [0, 1, 2, 3].map((index) => tokenPosition(2, token({ index })));
    expect(slots.map(({ x, y }) => ({ x, y }))).toEqual(HOUSE_GEOMETRIES[2].slots);
    expect(new Set(slots.map(({ groupKey }) => groupKey)).size).toBe(4);
  });

  it("uses absolute track cells and the relative-progress fallback", () => {
    const absolute = tokenPosition(1, token({ state: "MAIN_TRACK", cell: 23, progress: 13 }));
    expect(absolute).toMatchObject({ kind: "track", ...trackCellAt(23).center, groupKey: "track:23" });
    const fallback = tokenPosition(1, token({ state: "MAIN_TRACK", cell: null, progress: 3 }));
    expect(fallback).toMatchObject({ kind: "track", ...trackCellAt(13).center, groupKey: "track:13" });
  });

  it("uses lane progress, clamps invalid positions and locates finished tokens at lane finish", () => {
    const lane = tokenPosition(4, token({ state: "HOME_LANE", progress: 63 }));
    expect(lane).toMatchObject({ kind: "lane", ...laneCellAt(4, 3).center, groupKey: "lane:4:3" });
    const clamped = tokenPosition(4, token({ state: "HOME_LANE", progress: 99 }));
    expect(clamped).toMatchObject({ kind: "lane", ...laneCellAt(4, 4).center, groupKey: "lane:4:4" });
    const finished = tokenPosition(4, token({ state: "FINISHED", progress: 65 }));
    expect(finished).toMatchObject({ kind: "finished", ...laneCellAt(4, 5).center, groupKey: "finished:4" });
  });

  it("gives shared-cell and finish stacks a common key and stable distinct offsets", () => {
    const first = tokenPosition(0, token({ state: "MAIN_TRACK", cell: 7, progress: 7 }));
    const second = tokenPosition(2, token({ state: "MAIN_TRACK", cell: 7, progress: 47 }));
    expect(first.groupKey).toBe(second.groupKey);
    const offsets = [0, 1, 2, 3].map((ordinal) => stackOffset(ordinal, 4));
    expect(new Set(offsets.map(({ x, y }) => `${x}:${y}`)).size).toBe(4);
    expect(stackOffset(0, 1)).toEqual({ x: 0, y: 0 });
    expect(tokenPosition(0, token({ state: "FINISHED" })).groupKey).toBe("finished:0");
  });
});