import type { HouseId, HouseInfo } from "@/types";

/** Logical six-house route facts consumed by games; no SVG geometry lives here. */
export const BOARD_VERSION = "g2-balanced-78-v2";
export const TRACK_CELL_COUNT = 78;
export const CELLS_PER_SECTOR = 13;
/** Existing coloured middle-column home-lane cells (corridor rows 1..5). */
export const HOME_LANE_CORRIDOR_CELLS = 5;
/** Two additional real route cells inserted between lane H4 and the finish. */
export const HOME_EXTRA_CELL_COUNT = 2;
export const HOME_LANE_EXTRA_COUNT = HOME_EXTRA_CELL_COUNT;
/** Lane indices occupied by the two inserted extra home-path cells. */
export const HOME_EXTRA_LANE_INDICES: readonly number[] = Array.from(
  { length: HOME_EXTRA_CELL_COUNT },
  (_, index) => HOME_LANE_CORRIDOR_CELLS + index,
);
/**
 * Total private home-path positions including the five corridor lane cells,
 * two extra home-path cells and the finish anchor: H0..H7 (8 positions).
 */
export const HOME_LANE_LENGTH =
  HOME_LANE_CORRIDOR_CELLS + HOME_EXTRA_CELL_COUNT + 1;
/** Outer-row cells bypassed only by a house's own token when it turns home. */
export const SKIPPED_HOME_STRETCH_CELLS = 3;
/** Last main-track route progress (physical track cell beside lane H0). */
export const HOME_ENTRY_PROGRESS = TRACK_CELL_COUNT - SKIPPED_HOME_STRETCH_CELLS - 1;
/** First private-lane progress value; lane H0 is 75. */
export const LANE_PROGRESS_OFFSET = HOME_ENTRY_PROGRESS + 1;
export const FINISH_PROGRESS = LANE_PROGRESS_OFFSET + HOME_LANE_LENGTH - 1;
/** Safe star cell is the fourth box of the next corridor's column (start + 8). */
export const SAFE_STAR_OFFSET = 8;

/**
 * Authoritative P-01 house catalogue and team/schedule order.
 * House index, identity, colour, 13-cell start block and designated home-entry
 * cell are fixed by the shared contract; placement lives only in geometry.
 *
 *   index 0: VALKYRIE  (Red)    start 0  home entry 74
 *   index 1: DRAKONIS  (Blue)   start 13 home entry 9
 *   index 2: NORTHWOLF (Green)  start 26 home entry 22
 *   index 3: ELDERGROVE(Yellow) start 39 home entry 35
 *   index 4: ARCANUM   (Purple) start 52 home entry 48
 *   index 5: IRONCLAD  (Orange) start 65 home entry 61
 */
export const HOUSES: HouseInfo[] = [
  { index: 0, id: "VALKYRIE", name: "Valkyrie", colour: "Red", colourHex: "#e63946", startCell: 0, gatewayCell: 74 },
  { index: 1, id: "DRAKONIS", name: "Drakonis", colour: "Blue", colourHex: "#2f6fed", startCell: 13, gatewayCell: 9 },
  { index: 2, id: "NORTHWOLF", name: "Northwolf", colour: "Green", colourHex: "#2e9e5b", startCell: 26, gatewayCell: 22 },
  { index: 3, id: "ELDERGROVE", name: "Eldergrove", colour: "Yellow", colourHex: "#e0b414", startCell: 39, gatewayCell: 35 },
  { index: 4, id: "ARCANUM", name: "Arcanum", colour: "Purple", colourHex: "#8e44ad", startCell: 52, gatewayCell: 48 },
  { index: 5, id: "IRONCLAD", name: "Ironclad", colour: "Orange", colourHex: "#ef7d1a", startCell: 65, gatewayCell: 61 },
];

export const HOUSE_BY_ID: Record<HouseId, HouseInfo> = HOUSES.reduce(
  (result, house) => {
    result[house.id] = house;
    return result;
  },
  {} as Record<HouseId, HouseInfo>,
);

/** Stable backend-compatible id for one ordered private home-path position. */
export function homeLaneCellId(houseId: HouseId | string, laneIndex: number): string {
  if (!Number.isInteger(laneIndex) || laneIndex < 0 || laneIndex >= HOME_LANE_LENGTH) {
    throw new RangeError(`laneIndex out of range: ${laneIndex}`);
  }
  if (laneIndex < HOME_LANE_CORRIDOR_CELLS) {
    return `${houseId}_HOME_LANE_${laneIndex}`;
  }
  if (laneIndex === HOME_LANE_LENGTH - 1) {
    return `${houseId}_HOME_FINISH`;
  }
  return `${houseId}_HOME_EXTRA_${laneIndex - HOME_LANE_CORRIDOR_CELLS + 1}`;
}

/** Ordered private home-path ids H0..H7 for a house. */
export function homeLaneCellIds(houseId: HouseId | string): string[] {
  return Array.from({ length: HOME_LANE_LENGTH }, (_, laneIndex) =>
    homeLaneCellId(houseId, laneIndex),
  );
}

/** Shared star/start safe cells: each house start and its fourth-box star cell (+8). */
export const SAFE_CELLS: ReadonlySet<number> = new Set(
  HOUSES.flatMap((house) => [
    house.startCell,
    (house.startCell + SAFE_STAR_OFFSET) % TRACK_CELL_COUNT,
  ]),
);

/** Shared home-safe cells: each house's designated home-entry track cell. */
export const HOME_SAFE_CELLS: ReadonlySet<number> = new Set(
  HOUSES.map((house) => house.gatewayCell),
);

/** All protected common-track positions (star/start safe + home-safe). */
export const PROTECTED_CELLS: ReadonlySet<number> = new Set([
  ...SAFE_CELLS,
  ...HOME_SAFE_CELLS,
]);

/** Centralized capture-protection predicate for common-track cells. */
export function isSafePosition(cell: number, _teamId?: string | null): boolean {
  return PROTECTED_CELLS.has(cell);
}

export function isHomeSafeCell(cell: number): boolean {
  return HOME_SAFE_CELLS.has(cell);
}

/** True when ``cell`` is a house's starting-position track cell. */
export function isStartCell(cell: number): boolean {
  return HOUSES.some((house) => house.startCell === cell);
}

/** True when ``cell`` is a shared star cell (a safe cell that is not a start). */
export function isStarCell(cell: number): boolean {
  return SAFE_CELLS.has(cell) && !isStartCell(cell);
}

/** True when ``cell`` is a shared safe cell (start or star). */
export function isSharedSafeCell(cell: number): boolean {
  return isStartCell(cell) || isStarCell(cell);
}

/** Balanced H-1 house selections by the permanent clockwise slot index. */
export const BALANCED_HOUSES: Record<number, HouseId[]> = {
  2: ["VALKYRIE", "ELDERGROVE"],
  3: ["VALKYRIE", "NORTHWOLF", "ARCANUM"],
  4: ["VALKYRIE", "DRAKONIS", "ELDERGROVE", "ARCANUM"],
  5: ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM"],
  6: HOUSES.map((house) => house.id),
};
