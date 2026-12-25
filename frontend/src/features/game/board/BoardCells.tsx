import { HOUSES } from "@/game/board";
import { LANE_CELL_SIZE, TRACK_CELL_SIZE } from "./boardGeometry";
import { HOME_LANE_LAYOUT } from "./homeLaneLayout";
import { MAIN_TRACK_LAYOUT } from "./boardLayout";

interface BoardCellsProps {
  activeHouseIndices?: ReadonlySet<number>;
}

function starPoints(outer = 7, inner = 3.2): string {
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (-90 + index * 36) * (Math.PI / 180);
    return `${Math.cos(angle) * radius},${Math.sin(angle) * radius}`;
  }).join(" ");
}

export default function BoardCells({ activeHouseIndices }: BoardCellsProps) {
  return (
    <g className="board-cells">
      {HOUSES.map((house) => {
        const sectorCells = MAIN_TRACK_LAYOUT.filter((cell) => cell.sector === house.index);
        const active = activeHouseIndices?.has(house.index) ?? true;
        return (
          <g key={`track-section-${house.id}`} data-testid="track-section" data-sector={house.index}>
          {sectorCells.map((cell) => (
          <g
            key={`track-${cell.cell}`}
            transform={`translate(${cell.center.x} ${cell.center.y}) rotate(${cell.angle})`}
            data-testid="track-cell"
            data-cell={cell.cell}
            data-safe={cell.isSafe ? "true" : "false"}
            data-house={cell.houseId}
            data-sector={cell.sector}
          >
            <rect
              className="track-cell"
              x={-TRACK_CELL_SIZE * 0.45}
              y={-TRACK_CELL_SIZE * 0.45}
              width={TRACK_CELL_SIZE * 0.9}
              height={TRACK_CELL_SIZE * 0.9}
              fill="#f5e9d0"
              fillOpacity={cell.isSafe ? 0.98 : active ? 0.92 : 0.55}
              stroke="rgba(10,9,24,.72)"
              strokeWidth={1.4}
            />
            {cell.isStart && (
              <path
                d="M -5 4 L 0 -5 L 5 4 Z"
                fill={HOUSES[cell.sector].colourHex}
                stroke="#171225"
                strokeWidth={0.8}
                data-testid="start-marker"
                data-cell={cell.cell}
              />
            )}
            {cell.isSafe && !cell.isStart && (
              <polygon
                points={starPoints()}
                fill="#b8862b"
                stroke="#fff3d6"
                strokeWidth={0.6}
                data-testid="safe-star"
                data-cell={cell.cell}
              />
            )}
            {cell.isGateway && (
              <rect
                x={-3.8}
                y={-3.8}
                width={7.6}
                height={7.6}
                rx={1}
                transform="rotate(45)"
                fill="#ffd166"
                stroke="#3b2a12"
                strokeWidth={1}
                data-testid="gateway-marker"
                data-cell={cell.cell}
              />
            )}
            <text
              className="track-cell__label"
              x={0}
              y={3.5}
              textAnchor="middle"
              fill="#28203a"
            >
              {cell.cell + 1}
            </text>
          </g>
          ))}
          </g>
        );
      })}
      {HOME_LANE_LAYOUT.map((cells, houseIndex) => {
        const house = HOUSES[houseIndex];
        const active = activeHouseIndices?.has(houseIndex) ?? true;
        return (
          <g key={`lane-${house.id}`} data-testid="home-lane" data-house={house.id}>
            {cells.map((cell) => (
              <g
                key={`lane-${house.id}-${cell.laneIndex}`}
                transform={`translate(${cell.center.x} ${cell.center.y}) rotate(${cell.angle})`}
                data-testid="lane-cell"
                data-house={house.id}
                data-lane-index={cell.laneIndex}
              >
                <rect
                  x={-LANE_CELL_SIZE * 0.45}
                  y={-LANE_CELL_SIZE * 0.45}
                  width={LANE_CELL_SIZE * 0.9}
                  height={LANE_CELL_SIZE * 0.9}
                  fill={cell.isFinish ? "#f7d67a" : house.colourHex}
                  fillOpacity={cell.isFinish ? 0.98 : active ? 0.9 : 0.45}
                  stroke={cell.isFinish ? "#fff8e7" : "rgba(10,9,24,.7)"}
                  strokeWidth={cell.isFinish ? 2 : 1.2}
                />
                {cell.isFinish ? (
                  <polygon points={starPoints(7, 3)} fill="#3b2a12" />
                ) : (
                  <circle r={2.2} fill="#0b0918" opacity={0.45} />
                )}
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}
