import type { HouseId, HouseInfo } from "@/types";

/** Logical G-2 route facts consumed by the local game engine; no SVG geometry lives here. */
export const TRACK_CELL_COUNT = 60;
export const HOME_LANE_LENGTH = 6;
export const LANE_PROGRESS_OFFSET = TRACK_CELL_COUNT;
export const FINISH_PROGRESS = TRACK_CELL_COUNT + HOME_LANE_LENGTH - 1;

/** Six house positions in the target reference order (clockwise from upper-left):
 *  0: NORTHWOLF (Green) - upper-left
 *  1: IRONCLAD (Orange) - upper-right
 *  2: DRAKONIS (Blue) - right
 *  3: ELDERGROVE (Yellow) - lower-right
 *  4: ARCANUM (Purple) - lower-left
 *  5: VALKYRIE (Red) - left
 *
 * House start cells and gateway cells follow the G-2 balanced H-1 order:
 * startCell: 0, 10, 20, 30, 40, 50
 * gatewayCell: 59, 9, 19, 29, 39, 49
 */
export const HOUSES: HouseInfo[] = [
  { index: 0, id: "NORTHWOLF", name: "Northwolf", colour: "Green", colourHex: "#2e9e5b", startCell: 20, gatewayCell: 19 },
  { index: 1, id: "IRONCLAD", name: "Ironclad", colour: "Orange", colourHex: "#ef7d1a", startCell: 50, gatewayCell: 49 },
  { index: 2, id: "DRAKONIS", name: "Drakonis", colour: "Blue", colourHex: "#2f6fed", startCell: 10, gatewayCell: 9 },
  { index: 3, id: "ELDERGROVE", name: "Eldergrove", colour: "Yellow", colourHex: "#e0b414", startCell: 30, gatewayCell: 29 },
  { index: 4, id: "ARCANUM", name: "Arcanum", colour: "Purple", colourHex: "#8e44ad", startCell: 40, gatewayCell: 39 },
  { index: 5, id: "VALKYRIE", name: "Valkyrie", colour: "Red", colourHex: "#e63946", startCell: 0, gatewayCell: 59 },
];

export const HOUSE_BY_ID: Record<HouseId, HouseInfo> = HOUSES.reduce(
  (result, house) => {
    result[house.id] = house;
    return result;
  },
  {} as Record<HouseId, HouseInfo>,
);

/** Authoritative safe cells are unchanged: each house start and its +5 cell. */
export const SAFE_CELLS: ReadonlySet<number> = new Set(
  HOUSES.flatMap((house) => [house.startCell, (house.startCell + 5) % TRACK_CELL_COUNT])
);

/** Balanced H-1 house selections by the permanent clockwise slot index. */
export const BALANCED_HOUSES: Record<number, HouseId[]> = {
  2: ["VALKYRIE", "ARCANUM"],
  3: ["VALKYRIE", "NORTHWOLF", "ARCANUM"],
  4: ["VALKYRIE", "DRAKONIS", "ELDERGROVE", "ARCANUM"],
  5: ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM"],
  6: HOUSES.map((house) => house.id),
};