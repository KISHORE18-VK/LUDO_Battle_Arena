/* Board-coordinate anchors for cinematic staging.
 *
 * The overlay sits exactly on top of the 600x600 `.board-surface`, so a board
 * point (x, y) maps linearly to a CSS percentage. Capture cinematics stage the
 * victim at the authoritative `cell` from the event payload and resolve to the
 * victim house's base slot, regardless of the token's state in the snapshot. */

import { BOARD_SIZE, HOUSE_GEOMETRIES } from "@/features/game/board/boardGeometry";
import { trackCellAt } from "@/features/game/board/boardLayout";
import { rotateBoardPoint } from "@/features/game/board/boardOrientation";
import { HOUSES } from "@/game/board";
import type { HouseId } from "@/types";

export interface BoardPercentPoint {
  readonly left: number;
  readonly top: number;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(97, Math.max(3, Math.round(value * 100) / 100));
}

export function boardPointToPercent(point: { x: number; y: number }): BoardPercentPoint {
  return {
    left: clampPercent((point.x / BOARD_SIZE) * 100),
    top: clampPercent((point.y / BOARD_SIZE) * 100),
  };
}

export function houseIndexForHouseId(houseId: HouseId | string | null | undefined): number {
  if (!houseId) return 0;
  const found = HOUSES.find((house) => house.id === houseId);
  return typeof found?.index === "number" ? found.index : 0;
}

/** CSS percentage anchor for the authoritative capture cell. */
export function captureCellPercent(
  cell: number | null | undefined,
  rotationDegrees = 0,
): BoardPercentPoint {
  if (typeof cell !== "number" || !Number.isFinite(cell)) {
    return { left: 50, top: 50 };
  }
  try {
    return boardPointToPercent(rotateBoardPoint(trackCellAt(cell).center, rotationDegrees));
  } catch {
    return { left: 50, top: 50 };
  }
}

/** CSS percentage anchor for a house's base slot (token index 0..3). */
export function baseSlotPercent(
  houseId: HouseId | string | null | undefined,
  tokenIndex: number,
  rotationDegrees = 0,
): BoardPercentPoint {
  const houseIndex = houseIndexForHouseId(houseId);
  const geometry = HOUSE_GEOMETRIES[houseIndex] ?? HOUSE_GEOMETRIES[0];
  const normalizedIndex =
    Number.isFinite(tokenIndex) && geometry.slots.length > 0
      ? ((Math.trunc(tokenIndex) % geometry.slots.length) + geometry.slots.length) %
        geometry.slots.length
      : 0;
  const slot = geometry.slots[normalizedIndex] ?? geometry.slots[0];
  if (!slot) return { left: 50, top: 50 };
  return boardPointToPercent(rotateBoardPoint(slot, rotationDegrees));
}
