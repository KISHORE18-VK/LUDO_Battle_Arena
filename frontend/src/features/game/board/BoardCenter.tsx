import { HOUSES } from "@/game/board";
import {
  BOARD_CENTER,
  CENTRAL_HEX_VERTICES,
  CENTRAL_TRIANGLE_POLYGONS,
  toSvgPoints,
} from "./boardGeometry";

interface BoardCenterProps {
  activeHouseIndices?: ReadonlySet<number>;
}

export default function BoardCenter({ activeHouseIndices }: BoardCenterProps) {
  return (
    <g className="board-center">
      {CENTRAL_TRIANGLE_POLYGONS.map((triangle, index) => {
        const house = HOUSES[index];
        const active = activeHouseIndices?.has(index) ?? true;
        return (
          <polygon
            key={`center-${house.id}`}
            points={toSvgPoints(triangle)}
            fill={house.colourHex}
            fillOpacity={active ? 0.94 : 0.38}
            stroke="#0a0918"
            strokeWidth={1.5}
            data-testid="central-sector"
            data-house={house.id}
          />
        );
      })}
      <defs>
        <radialGradient id="arena-core" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#3b2a5c" />
          <stop offset="65%" stopColor="#1b1433" />
          <stop offset="100%" stopColor="#0b0a1a" />
        </radialGradient>
      </defs>
      <polygon
        points={toSvgPoints(CENTRAL_HEX_VERTICES)}
        fill="url(#arena-core)"
        stroke="#e8c67a"
        strokeWidth={2.2}
      />
      <path
        d={`M ${BOARD_CENTER.x} ${BOARD_CENTER.y - 15} L ${BOARD_CENTER.x + 4} ${BOARD_CENTER.y - 4} L ${BOARD_CENTER.x + 16} ${BOARD_CENTER.y - 3} L ${BOARD_CENTER.x + 7} ${BOARD_CENTER.y + 4} L ${BOARD_CENTER.x + 10} ${BOARD_CENTER.y + 15} L ${BOARD_CENTER.x} ${BOARD_CENTER.y + 9} L ${BOARD_CENTER.x - 10} ${BOARD_CENTER.y + 15} L ${BOARD_CENTER.x - 7} ${BOARD_CENTER.y + 4} L ${BOARD_CENTER.x - 16} ${BOARD_CENTER.y - 3} L ${BOARD_CENTER.x - 4} ${BOARD_CENTER.y - 4} Z`}
        fill="#f7d67a"
        stroke="#fff2c3"
        strokeWidth={0.8}
      />
      <text
        x={BOARD_CENTER.x}
        y={BOARD_CENTER.y + 22}
        textAnchor="middle"
        className="citadel-label"
        fill="#f7d67a"
      >
        CITADEL
      </text>
    </g>
  );
}