import type { TokenView } from "@/types";
import { HOME_LANE_LENGTH, HOUSES, LANE_PROGRESS_OFFSET, TRACK_CELL_COUNT } from "@/game/board";
import { HOUSE_GEOMETRIES, type Point } from "./boardGeometry";
import { laneCellAt } from "./homeLaneLayout";
import { trackCellAt } from "./boardLayout";

export type TokenPositionKind = "track" | "lane" | "base" | "finished";

export interface TokenPosition {
  kind: TokenPositionKind;
  x: number;
  y: number;
  groupKey: string;
  /** Visual square size of the occupied cell when it differs from CELL_SIZE. */
  cellSize?: number;
  isExtra?: boolean;
}

export function tokenPosition(houseIndex: number, token: TokenView): TokenPosition {
  if (token.state === "BASE") {
    const house = HOUSE_GEOMETRIES[houseIndex] ?? HOUSE_GEOMETRIES[0];
    const slot = house.slots[token.index] ?? house.slots[0];
    return { kind: "base", x: slot.x, y: slot.y, groupKey: `base:${houseIndex}:${token.index}` };
  }
  if (token.state === "FINISHED") {
    const finish = laneCellAt(houseIndex, HOME_LANE_LENGTH - 1).center;
    return { kind: "finished", x: finish.x, y: finish.y, groupKey: `finished:${houseIndex}` };
  }
  if (token.state === "HOME_LANE") {
    const rawIndex = (token.progress ?? LANE_PROGRESS_OFFSET) - LANE_PROGRESS_OFFSET;
    const index = Math.max(0, Math.min(HOME_LANE_LENGTH - 2, Number.isFinite(rawIndex) ? rawIndex : 0));
    const cell = laneCellAt(houseIndex, index);
    return {
      kind: "lane",
      x: cell.center.x,
      y: cell.center.y,
      groupKey: `lane:${houseIndex}:${index}`,
      cellSize: cell.cellSize,
      isExtra: cell.isExtra,
    };
  }

  const houseStart = HOUSES[houseIndex]?.startCell ?? HOUSES[0].startCell;
  const cell = token.cell ?? ((houseStart + (token.progress ?? 0)) % TRACK_CELL_COUNT);
  const track = trackCellAt(cell);
  return { kind: "track", x: track.center.x, y: track.center.y, groupKey: `track:${track.cell}` };
}

/** Stable fan-out for multiple tokens on one shared track or lane cell. */
export function stackOffset(ordinal: number, total: number, spread = 5): Point {
  if (total <= 1) return { x: 0, y: 0 };
  const radius = total <= 4 ? spread : spread + 2;
  const angle = (2 * Math.PI * ordinal) / total - Math.PI / 2;
  return {
    x: Math.round(radius * Math.cos(angle) * 100) / 100,
    y: Math.round(radius * Math.sin(angle) * 100) / 100,
  };
}