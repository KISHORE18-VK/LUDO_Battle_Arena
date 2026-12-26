import { HOUSES } from "@/game/board";
import {
  HOUSE_GEOMETRIES,
  HOUSE_PLATE_CORNER_RADIUS,
  HOUSE_PLATE_SIZE,
  HOUSE_SLOT_RADIUS,
  OUTER_HEX_VERTICES,
  toSvgPoints,
} from "./boardGeometry";
import { BOARD_HOUSE_COLOURS, BOARD_PALETTE } from "./boardPalette";

interface BoardHousesProps {
  activeHouseIndices?: ReadonlySet<number>;
  currentTeamId?: string | null;
  teams?: Array<{ id: string; house_index: number }>;
}

export default function BoardHouses({
  activeHouseIndices,
  currentTeamId = null,
  teams = [],
}: BoardHousesProps) {
  return (
    <g className="board-houses">
      <polygon
        points={toSvgPoints(OUTER_HEX_VERTICES)}
        fill={BOARD_PALETTE.background}
        stroke={BOARD_PALETTE.ink}
        strokeWidth={2.6}
        strokeLinejoin="round"
        data-testid="board-outline"
      />
      {HOUSE_GEOMETRIES.map((geometry) => {
        const house = HOUSES[geometry.index];
        const houseColour = BOARD_HOUSE_COLOURS[house.id];
        const active = activeHouseIndices?.has(house.index) ?? true;
        const current = teams.some(
          (team) => team.id === currentTeamId && team.house_index === house.index,
        );
        return (
          <g key={house.id} data-house={house.id}>
            <polygon
              points={toSvgPoints(geometry.polygon)}
              fill={houseColour}
              fillOpacity={active ? 1 : 0.35}
              stroke={BOARD_PALETTE.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
              data-testid="house-sector"
            />
            <g
              transform={`translate(${geometry.plateCenter.x} ${geometry.plateCenter.y}) rotate(${geometry.angle})`}
              data-testid="house-plate"
              data-house={house.id}
              data-active={active ? "true" : "false"}
              opacity={active ? 1 : 0.5}
            >
              <rect
                x={-HOUSE_PLATE_SIZE / 2}
                y={-HOUSE_PLATE_SIZE / 2}
                width={HOUSE_PLATE_SIZE}
                height={HOUSE_PLATE_SIZE}
                rx={HOUSE_PLATE_CORNER_RADIUS}
                fill={BOARD_PALETTE.cell}
                fillOpacity={1}
                stroke={current ? "#e8c67a" : BOARD_PALETTE.ink}
                strokeWidth={current ? 3 : 2}
                className={current ? "house-plate house-plate--active" : "house-plate"}
              />
            </g>
            {geometry.slots.map((slot, index) => (
              <g
                key={`base-slot-${index}`}
                transform={`translate(${slot.x} ${slot.y})`}
                opacity={active ? 1 : 0.5}
              >
                <circle
                  r={HOUSE_SLOT_RADIUS}
                  fill={houseColour}
                  stroke={BOARD_PALETTE.ink}
                  strokeWidth={1.8}
                />
              </g>
            ))}
          </g>
        );
      })}
      <title>Six-house Ludo board</title>
    </g>
  );
}
