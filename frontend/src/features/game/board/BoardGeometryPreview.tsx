import { BOARD_SIZE } from "./boardGeometry";
import BoardCells from "./BoardCells";
import BoardCenter from "./BoardCenter";
import BoardHouses from "./BoardHouses";

/** Static geometry-only preview shared with the live board composition. */
export default function BoardGeometryPreview() {
  return (
    <svg
      className="arena-board arena-board--preview"
      viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
      role="img"
      aria-label="Six-player Ludo board geometry preview"
      data-testid="board-geometry-preview"
    >
      <BoardHouses />
      <BoardCells />
      <BoardCenter />
    </svg>
  );
}