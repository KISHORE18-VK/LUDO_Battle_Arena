import { useMemo } from "react";
import type { LegalMove, TokenView } from "@/types";
import { HOUSES, HOME_LANE_CORRIDOR_CELLS, HOME_LANE_LENGTH } from "@/game/board";
import { BOARD_SIZE, CELL_SIZE } from "./boardGeometry";
import { laneCellAt } from "./homeLaneLayout";
import { trackCellAt } from "./boardLayout";
import { tokenPosition, type TokenPositionKind } from "./tokenPosition";
import {
  computeTokenLayout,
  cellKindForTrackCell,
  type CellKind,
} from "./tokenLayout";
import {
  invertBoardRotation,
  isValidHouseIndex,
  normalizeDegrees,
  rotateBoardPoint,
  rotationDegreesForHouse,
} from "./boardOrientation";
import { resolveTokenAtPoint, type TokenHitTarget } from "./tokenHitTest";
import {
  CharacterCoinLayer,
  HouseCharacterCoin,
  type CharacterCoinActor,
  type CoinMovementPhase,
  type CoinMovementSequence,
  type HouseFlashEvent,
} from "@/animations/coins";
import type { HouseId } from "@/types";
import { formatRouteLabel } from "@/game/format";
import BoardCells from "./BoardCells";
import BoardCenter from "./BoardCenter";
import BoardHouses from "./BoardHouses";
import "./board.css";

export interface BoardProps {
  teams: Array<{
    id: string;
    name: string;
    house_index: number;
    colour_hex: string;
    tokens: TokenView[];
  }>;
  activeHouseIndices?: number[];
  currentTeamId?: string | null;
  legalMoves?: LegalMove[];
  selectedTokenId?: string | null;
  onTokenClick?: (teamId: string, tokenIndex: number) => void;
  /** Direct on-board move selection: clicking a destination marker submits it. */
  onMove?: (move: LegalMove) => void;
  /** Locks the on-board move markers while the dice or pieces are animating. */
  movesLocked?: boolean;
  highlightedTokenIds?: string[];
  lastMovedTokenId?: string | null;
  /** Authoritative per-cell movement animation supplied by GameScreen. */
  coinMovement?: {
    sequence: CoinMovementSequence | null;
    phase: CoinMovementPhase;
  };
  /**
   * Viewer-anchored view rotation around the board centre in clockwise 60°
   * steps. Purely presentational; canonical geometry and logical state are
   * never altered. When omitted it is derived from `viewerHouseIndex`.
   */
  rotationDegrees?: number;
  /** Resolved local viewer house index (0..5), or null for canonical view. */
  viewerHouseIndex?: number | null;
  /** Most recent capture/finish flashes for the 3D house dioramas, keyed by house. */
  houseFlashes?: Readonly<Partial<Record<HouseId, HouseFlashEvent>>>;
}

interface PlacedToken {
  token: TokenView;
  teamId: string;
  teamName: string;
  houseIndex: number;
  colourHex: string;
  x: number;
  y: number;
  kind: TokenPositionKind;
  groupSize: number;
  /** Shared-cell layout category used for dynamic positioning. */
  cellKind: CellKind;
  /** Dynamic scale returned by the layout calculator. */
  scale: number;
}

export default function Board({
  teams,
  activeHouseIndices,
  currentTeamId = null,
  legalMoves = [],
  selectedTokenId = null,
  onTokenClick,
  onMove,
  movesLocked = false,
  highlightedTokenIds = [],
  lastMovedTokenId = null,
  coinMovement,
  rotationDegrees,
  viewerHouseIndex = null,
  houseFlashes,
}: BoardProps) {
  const rotation =
    rotationDegrees === undefined
      ? rotationDegreesForHouse(viewerHouseIndex)
      : normalizeDegrees(rotationDegrees);
  const resolvedViewerHouse = isValidHouseIndex(viewerHouseIndex)
    ? viewerHouseIndex
    : null;

  const activeHouses = useMemo(() => {
    if (activeHouseIndices && activeHouseIndices.length > 0) return new Set(activeHouseIndices);
    if (teams.length > 0) return new Set(teams.map((team) => team.house_index));
    return new Set(HOUSES.map((house) => house.index));
  }, [activeHouseIndices, teams]);

  const movableTokenIds = useMemo(
    () => new Set(legalMoves.map((move) => move.token_id)),
    [legalMoves],
  );

  const movesPerToken = useMemo(() => {
    const counts = new Map<string, number>();
    for (const move of legalMoves) {
      counts.set(move.token_id, (counts.get(move.token_id) ?? 0) + 1);
    }
    return counts;
  }, [legalMoves]);

  // Only a selected coin with multiple routes needs visible, clickable route
  // markers. For single-route coins the coin itself is the input, so overlay
  // buttons must never sit on top of (or block) other coins on the board.
  const choosingRouteFor =
    selectedTokenId && (movesPerToken.get(selectedTokenId) ?? 0) > 1
      ? selectedTokenId
      : null;

  const teamHouseIndex = useMemo(
    () => new Map(teams.map((team) => [team.id, team.house_index])),
    [teams],
  );

  // The house whose turn it currently is, for the 3D diorama's turn-reactive beacon.
  const activeHouseId = useMemo<HouseId | null>(() => {
    const team = teams.find((candidate) => candidate.id === currentTeamId);
    if (!team) return null;
    return HOUSES.find((house) => house.index === team.house_index)?.id ?? null;
  }, [currentTeamId, teams]);

  const moveDestination = useMemo(() => {
    return (move: LegalMove, houseIndex: number) => {
      if (move.to_state === "MAIN_TRACK" && move.to_cell !== null) {
        return trackCellAt(move.to_cell).center;
      }
      if (move.to_state === "HOME_LANE" || move.to_state === "FINISHED") {
        return laneCellAt(
          houseIndex,
          move.to_state === "FINISHED" ? HOME_LANE_LENGTH - 1 : move.to_lane_index ?? 0,
        ).center;
      }
      return undefined;
    };
  }, []);

  const targets = useMemo(() => {
    const seen = new Set<string>();
    return legalMoves.flatMap((move) => {
      const houseIndex = teamHouseIndex.get(move.team_id) ?? 0;
      const destination = moveDestination(move, houseIndex);
      if (!destination) return [];
      const key = `${Math.round(destination.x)}:${Math.round(destination.y)}:${move.to_state}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const team = teams.find((candidate) => candidate.id === move.team_id);
      return [{
        key,
        x: destination.x,
        y: destination.y,
        colour: team?.colour_hex ?? "#e8c67a",
        label: move.finishes ? "Reach citadel" : move.exits_base ? "Leave base" : "Move here",
      }];
    });
  }, [legalMoves, moveDestination, teamHouseIndex, teams]);

  // One clickable marker per legal move, positioned in the rotated visual
  // board space so the player can choose a destination directly on the board.
  const moveOptions = useMemo(() => {
    return legalMoves.map((move) => {
      const houseIndex = teamHouseIndex.get(move.team_id) ?? 0;
      const destination =
        moveDestination(move, houseIndex) ?? {
          x: BOARD_SIZE / 2,
          y: BOARD_SIZE / 2,
        };
      const visual = rotateBoardPoint(destination, rotation);
      const team = teams.find((candidate) => candidate.id === move.team_id);
      return {
        move,
        x: visual.x,
        y: visual.y,
        colour: team?.colour_hex ?? "#e8c67a",
      };
    });
  }, [legalMoves, moveDestination, rotation, teamHouseIndex, teams]);

  const placedTokens = useMemo<PlacedToken[]>(() => {
    const groups = new Map<string, Array<{
      token: TokenView;
      teamId: string;
      teamName: string;
      houseIndex: number;
      colourHex: string;
      kind: TokenPositionKind;
      x: number;
      y: number;
      groupKey: string;
    }>>();

    for (const team of teams) {
      for (const token of team.tokens) {
        const position = tokenPosition(team.house_index, token);
        const bucket = groups.get(position.groupKey) ?? [];
        bucket.push({
          token,
          teamId: team.id,
          teamName: team.name,
          houseIndex: team.house_index,
          colourHex: team.colour_hex,
          kind: position.kind,
          x: position.x,
          y: position.y,
          groupKey: position.groupKey,
        });
        groups.set(position.groupKey, bucket);
      }
    }

    const placed: PlacedToken[] = [];
    for (const bucket of groups.values()) {
      const baseX = bucket[0].x;
      const baseY = bucket[0].y;

      let cellKind: CellKind = "base";
      if (bucket[0].groupKey.startsWith("track:")) {
        const cell = Number(bucket[0].groupKey.slice("track:".length));
        cellKind = cellKindForTrackCell(cell);
      } else if (bucket[0].groupKey.startsWith("lane:")) {
        const laneIndex = Number(bucket[0].groupKey.split(":")[2]);
        cellKind = laneIndex >= HOME_LANE_CORRIDOR_CELLS ? "extra" : "lane";
      } else if (bucket[0].groupKey.startsWith("finished:")) {
        cellKind = "finish";
      }

      const occupants = bucket.map((entry) => ({
        tokenId: entry.token.id,
        teamId: entry.teamId,
        index: entry.token.index,
      }));
      const layout = computeTokenLayout({ cellKind, tokens: occupants, cellSize: CELL_SIZE });
      const layoutByToken = new Map(layout.map((entry) => [entry.tokenId, entry]));

      bucket.forEach((entry) => {
        const lay = layoutByToken.get(entry.token.id) ?? { x: 0, y: 0, scale: 1 };
        placed.push({
          token: entry.token,
          teamId: entry.teamId,
          teamName: entry.teamName,
          houseIndex: entry.houseIndex,
          colourHex: entry.colourHex,
          kind: entry.kind,
          x: baseX + lay.x,
          y: baseY + lay.y,
          groupSize: bucket.length,
          cellKind,
          scale: lay.scale,
        });
      });
    }
    return placed;
  }, [teams]);

  const highlighted = useMemo(() => new Set(highlightedTokenIds), [highlightedTokenIds]);

  const hitTargets = useMemo<TokenHitTarget[]>(
    () =>
      placedTokens.map((placed) => ({
        tokenId: placed.token.id,
        teamId: placed.teamId,
        tokenIndex: placed.token.index,
        x: placed.x,
        y: placed.y,
        scale: placed.scale,
      })),
    [placedTokens],
  );

  // Overlapping enlarged tap circles cannot rely on SVG paint order: resolve a
  // pointer click to the token anchor nearest the pointer in canonical board
  // space so tapping a home-lane (or stacked) coin always picks that coin.
  const handleTokenActivate = (
    teamId: string,
    tokenIndex: number,
    point?: { clientX: number; clientY: number; ownerSvg: SVGSVGElement | null },
  ) => {
    if (!onTokenClick) return;
    const svg = point?.ownerSvg ?? null;
    if (point && svg && typeof svg.getScreenCTM === "function" && typeof DOMPoint !== "undefined") {
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const viewPoint = new DOMPoint(point.clientX, point.clientY).matrixTransform(ctm.inverse());
        const canonical = rotateBoardPoint(
          { x: viewPoint.x, y: viewPoint.y },
          invertBoardRotation(rotation),
        );
        const hit = resolveTokenAtPoint(hitTargets, canonical);
        if (hit) {
          if (movableTokenIds.has(hit.tokenId)) {
            onTokenClick(hit.teamId, hit.tokenIndex);
          }
          return;
        }
      }
    }
    onTokenClick(teamId, tokenIndex);
  };

  // One actor per rendered token. At canonical 0° x/y are the exact board-SVG
  // anchors shared with the HouseCharacterCoin <g> (including stack offsets);
  // under a viewer rotation the whole visual point is rotated rigidly around
  // the board centre so the 3D GLB pedestal matches the rotated SVG token.
  const actors = useMemo<CharacterCoinActor[]>(
    () =>
      placedTokens.map((placed) => {
        const visual = rotateBoardPoint({ x: placed.x, y: placed.y }, rotation);
        return {
          tokenId: placed.token.id,
          teamId: placed.teamId,
          houseIndex: placed.houseIndex,
          houseName: placed.teamName,
          colourHex: placed.colourHex,
          tokenIndex: placed.token.index,
          tokenState: placed.token.state,
          kind: placed.kind,
          x: visual.x,
          y: visual.y,
          scale: placed.scale,
          movable: movableTokenIds.has(placed.token.id),
          selected: selectedTokenId === placed.token.id,
          moved: lastMovedTokenId === placed.token.id,
          captured: highlighted.has(placed.token.id),
          finished: placed.kind === "finished" || placed.token.state === "FINISHED",
        };
      }),
    [highlighted, lastMovedTokenId, movableTokenIds, placedTokens, rotation, selectedTokenId],
  );

  // Rotate the authoritative path into the same visual board space as the
  // actors without mutating the canonical sequence owned by the controller.
  const visualSequence = useMemo<CoinMovementSequence | null>(() => {
    const sequence = coinMovement?.sequence ?? null;
    if (!sequence || rotation === 0) return sequence;
    return {
      ...sequence,
      from: rotateBoardPoint(sequence.from, rotation),
      cells: sequence.cells.map((cell) => rotateBoardPoint(cell, rotation)),
    };
  }, [coinMovement?.sequence, rotation]);

  return (
    <>
    <svg
      className="arena-board"
      viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
      role="img"
      aria-label="Ludo Battle Arena board"
      data-testid="arena-board"
      data-rotation-degrees={String(rotation)}
      data-viewer-house={resolvedViewerHouse === null ? undefined : String(resolvedViewerHouse)}
    >
      <g
        className="board-rotor"
        data-testid="board-rotor"
        data-rotation-degrees={String(rotation)}
        style={{
          transform: `rotate(${rotation}deg)`,
          transformBox: "view-box",
          transformOrigin: "300px 300px",
        }}
      >
        <BoardHouses activeHouseIndices={activeHouses} currentTeamId={currentTeamId} teams={teams} />
        {/* Central wedges paint first so the private lane/extras/cells stay on top. */}
        <BoardCenter activeHouseIndices={activeHouses} />
        <BoardCells activeHouseIndices={activeHouses} />

        {targets.map((target) => (
          <g
            key={`target-${target.key}`}
            className="move-marker"
            data-testid="move-target"
            data-label={target.label}
            transform={`translate(${target.x} ${target.y})`}
            pointerEvents="none"
          >
            <circle r={16} fill="none" stroke={target.colour} strokeWidth={2.4} strokeDasharray="5 4" />
            <circle r={19} fill="none" stroke="#fff8e7" strokeWidth={0.8} opacity={0.5} />
          </g>
        ))}

        {placedTokens.map((placed) => {
          const { token, teamId, teamName, houseIndex, colourHex, x, y, kind } = placed;
          const movable = movableTokenIds.has(token.id);
          const interactive = movable && typeof onTokenClick === "function";
          return (
            <HouseCharacterCoin
              key={token.id}
              token={token}
              houseIndex={houseIndex}
              houseName={teamName}
              teamId={teamId}
              colourHex={colourHex}
              x={x}
              y={y}
              scale={placed.scale}
              kind={kind}
              movable={movable}
              selected={selectedTokenId === token.id}
              captured={highlighted.has(token.id)}
              moved={lastMovedTokenId === token.id}
              interactive={interactive}
              rotationDegrees={rotation}
              onActivate={
                interactive
                  ? (point) => handleTokenActivate(teamId, token.index, point)
                  : undefined
              }
            />
          );
        })}
      </g>
    </svg>
    <CharacterCoinLayer
      actors={actors}
      sequence={visualSequence}
      phase={coinMovement?.phase ?? "IDLE"}
      rotationDegrees={rotation}
      activeHouseId={activeHouseId}
      houseFlashes={houseFlashes}
    />
    {onMove && moveOptions.length > 0 && (
      <div className="board-move-layer" data-testid="board-move-layer">
        {moveOptions.map(({ move, x, y, colour }) => {
          const selected = selectedTokenId === move.token_id;
          const choosable = choosingRouteFor === move.token_id;
          const label = formatRouteLabel(move);
          return (
            <button
              key={`${move.token_id}:${move.route}`}
              type="button"
              className={`board-move-option ${choosable ? "board-move-option--choosable" : ""} ${
                selected ? "move-option--selected" : ""
              }`}
              style={{
                left: `${(x / BOARD_SIZE) * 100}%`,
                top: `${(y / BOARD_SIZE) * 100}%`,
                ["--move-colour" as string]: colour,
              }}
              onClick={() => onMove(move)}
              disabled={movesLocked}
              tabIndex={choosable ? 0 : -1}
              data-testid="move-option"
              data-token-id={move.token_id}
              data-route={move.route}
              title={`Token ${move.token_index + 1} — ${label}`}
            >
              <span className="board-move-option__badge" aria-hidden="true">
                {move.token_index + 1}
              </span>
              <span className="visually-hidden">
                <span className="move-option__token">Token {move.token_index + 1}</span>{" "}
                <span className="move-option__label">
                  {label}
                  {move.captures.length > 0 && (
                    <em> · captures {move.captures.length}</em>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    )}
    </>
  );
}