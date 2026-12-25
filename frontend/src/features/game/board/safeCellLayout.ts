import { HOUSES, SAFE_CELLS } from "@/game/board";
import { MAIN_TRACK_BY_INDEX } from "./boardLayout";

export const SAFE_CELL_LAYOUT = [...SAFE_CELLS]
  .sort((a, b) => a - b)
  .map((cell) => {
    const track = MAIN_TRACK_BY_INDEX.get(cell);
    if (!track) throw new Error(`Safe cell ${cell} has no visual track coordinate`);
    return { cell, center: track.center, isStart: track.isStart, houseId: track.houseId };
  });

export const GATEWAY_LAYOUT = HOUSES.map((house) => {
  const track = MAIN_TRACK_BY_INDEX.get(house.gatewayCell);
  if (!track) throw new Error(`Gateway ${house.gatewayCell} has no visual track coordinate`);
  return {
    houseIndex: house.index,
    houseId: house.id,
    cell: house.gatewayCell,
    center: track.center,
  };
});