import { HOUSES } from "@/game/board";
import { CELL_SIZE, CORRIDOR_BUFFER_CELLS } from "./boardGeometry";
import { BOARD_HOUSE_COLOURS, BOARD_PALETTE } from "./boardPalette";
import { HOME_LANE_LAYOUT } from "./homeLaneLayout";
import { MAIN_TRACK_LAYOUT } from "./boardLayout";

interface BoardCellsProps {
  activeHouseIndices?: ReadonlySet<number>;
}

function starPoints(outer = 10, inner = 4.4): string {
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (-90 + index * 36) * (Math.PI / 180);
    return `${Math.cos(angle) * radius},${Math.sin(angle) * radius}`;
  }).join(" ");
}

/** Shared cell square; one cell unit on the canonical corridor grid. */
function CellSquare({
  fill,
  opacity = 1,
  size = CELL_SIZE,
  testId,
}: {
  fill: string;
  opacity?: number;
  /** Square side length in board units; extra home-path cells are smaller. */
  size?: number;
  testId?: string;
}) {
  return (
    <rect
      x={-size / 2}
      y={-size / 2}
      width={size}
      height={size}
      fill={fill}
      fillOpacity={opacity}
      stroke={BOARD_PALETTE.ink}
      strokeWidth={1.1}
      data-testid={testId}
    />
  );
}

export default function BoardCells({ activeHouseIndices }: BoardCellsProps) {
  return (
    <g className="board-cells">
      {/* Compatibility pass: full 60-cell corridors have no unassigned buffer cells. */}
      {CORRIDOR_BUFFER_CELLS.map((cell) => (
        <g
          key={`corridor-buffer-${cell.houseIndex}-${cell.column}`}
          transform={`translate(${cell.center.x} ${cell.center.y}) rotate(${cell.rotationDegrees})`}
          data-testid="corridor-buffer-cell"
          data-house={cell.houseId}
          data-row={cell.row}
          data-column={cell.column}
        >
          <CellSquare fill={BOARD_PALETTE.cell} />
        </g>
      ))}

      {HOUSES.map((house) => {
        const houseColour = BOARD_HOUSE_COLOURS[house.id];
        const sectorCells = MAIN_TRACK_LAYOUT
          .filter((cell) => cell.sector === house.index)
          .sort((a, b) => a.cell - b.cell);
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
                data-row={cell.row}
                data-column={cell.column}
              >
                <CellSquare
                  fill={cell.isStart ? houseColour : BOARD_PALETTE.cell}
                  opacity={active ? 1 : 0.5}
                />
                {cell.isStart && (
                  <path
                    d="M 0 7.5 L -6.4 -5 L 6.4 -5 Z"
                    fill={BOARD_PALETTE.ink}
                    stroke={BOARD_PALETTE.ink}
                    strokeLinejoin="round"
                    strokeWidth={0.7}
                    data-testid="start-marker"
                    data-cell={cell.cell}
                  />
                )}
                {cell.isSafe && !cell.isStart && (
                  <polygon
                    points={starPoints()}
                    fill={BOARD_PALETTE.star}
                    stroke={BOARD_PALETTE.star}
                    strokeWidth={0.8}
                    strokeLinejoin="round"
                    data-testid="safe-star"
                    data-cell={cell.cell}
                  />
                )}
                {cell.isGateway && (
                  <rect
                    x={-4}
                    y={-4}
                    width={8}
                    height={8}
                    rx={1}
                    fill="none"
                    stroke="none"
                    opacity={0}
                    data-testid="gateway-marker"
                    data-cell={cell.cell}
                  />
                )}
              </g>
            ))}
          </g>
        );
      })}

      {HOME_LANE_LAYOUT.map((cells, houseIndex) => {
        const house = HOUSES[houseIndex];
        const houseColour = BOARD_HOUSE_COLOURS[house.id];
        const active = activeHouseIndices?.has(houseIndex) ?? true;
        return (
          <g key={`lane-${house.id}`} data-testid="home-lane" data-house={house.id}>
            {cells.map((cell) => (
              <g
                key={`lane-${house.id}-${cell.laneIndex}`}
                transform={`translate(${cell.center.x} ${cell.center.y}) rotate(${cell.angle})`}
                data-testid="lane-cell"
                data-house={house.id}
                data-cell-id={cell.cellId}
                data-lane-index={cell.laneIndex}
                data-extra={cell.isExtra ? "true" : "false"}
                data-extra-index={cell.extraIndex ?? undefined}
                data-cell-size={cell.cellSize}
                data-finish={cell.isFinish ? "true" : "false"}
              >
                {cell.isFinish ? (
                  // The finish is the coloured central triangle itself; keep
                  // an invisible route anchor for the engine/token mapping.
                  <rect
                    x={-CELL_SIZE / 2}
                    y={-CELL_SIZE / 2}
                    width={CELL_SIZE}
                    height={CELL_SIZE}
                    fill="none"
                    stroke="none"
                    opacity={0}
                    data-testid="home-finish-anchor"
                  />
                ) : (
                  <CellSquare
                    fill={houseColour}
                    opacity={active ? 1 : 0.5}
                    size={cell.cellSize}
                    testId={cell.isExtra ? "home-extra-cell" : undefined}
                  />
                )}
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}
