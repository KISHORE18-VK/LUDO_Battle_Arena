import { HOUSES } from "@/game/board";
import { CENTRAL_TRIANGLE_POLYGONS, toSvgPoints } from "./boardGeometry";
import { BOARD_HOUSE_COLOURS, BOARD_PALETTE } from "./boardPalette";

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
            fill={BOARD_HOUSE_COLOURS[house.id]}
            fillOpacity={active ? 1 : 0.42}
            stroke={BOARD_PALETTE.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
            data-testid="central-sector"
            data-house={house.id}
          />
        );
      })}
    </g>
  );
}
