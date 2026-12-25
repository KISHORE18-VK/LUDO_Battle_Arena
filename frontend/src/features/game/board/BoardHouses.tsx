import { HOUSES } from "@/game/board";
import { HOUSE_GEOMETRIES, OUTER_HEX_VERTICES, toSvgPoints } from "./boardGeometry";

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
        fill="#100d25"
        stroke="rgba(232,198,122,.82)"
        strokeWidth={2.5}
        data-testid="board-outline"
      />
      {HOUSE_GEOMETRIES.map((geometry) => {
        const house = HOUSES[geometry.index];
        const active = activeHouseIndices?.has(house.index) ?? true;
        const current = teams.some(
          (team) => team.id === currentTeamId && team.house_index === house.index,
        );
        return (
          <g key={house.id} data-house={house.id}>
            <polygon
              points={toSvgPoints(geometry.polygon)}
              fill={house.colourHex}
              fillOpacity={active ? 0.24 : 0.09}
              stroke={house.colourHex}
              strokeOpacity={active ? 0.72 : 0.28}
              strokeWidth={1.5}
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
                x={-32}
                y={-32}
                width={64}
                height={64}
                rx={11}
                fill="#f5e9d0"
                fillOpacity={0.96}
                stroke={current ? "#fff8e7" : house.colourHex}
                strokeWidth={current ? 3 : 2}
                className={current ? "house-plate house-plate--active" : "house-plate"}
              />
              {geometry.slots.map((slot, index) => (
                <g
                  key={`base-slot-${index}`}
                  transform={`translate(${slot.x - geometry.plateCenter.x} ${slot.y - geometry.plateCenter.y})`}
                >
                  <circle r={11} fill={house.colourHex} stroke="#fff8e7" strokeWidth={1.3} />
                  <circle r={7} fill="rgba(8,7,20,.12)" />
                </g>
              ))}
              <text
                x={0}
                y={47}
                textAnchor="middle"
                fill="#fdf6e3"
                className="house-plate__name"
              >
                {house.name.toUpperCase()}
              </text>
            </g>
          </g>
        );
      })}
      <title>Six-house Ludo board</title>
    </g>
  );
}
