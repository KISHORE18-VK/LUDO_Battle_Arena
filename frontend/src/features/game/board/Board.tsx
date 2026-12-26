import { useMemo } from "react";
import type { LegalMove, TokenView } from "@/types";
import { HOUSES, HOME_LANE_LENGTH } from "@/game/board";
import { BOARD_SIZE } from "./boardGeometry";
import { laneCellAt } from "./homeLaneLayout";
import { trackCellAt } from "./boardLayout";
import { stackOffset, tokenPosition, type TokenPositionKind } from "./tokenPosition";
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
  highlightedTokenIds?: string[];
  lastMovedTokenId?: string | null;
}

interface PlacedToken {
  token: TokenView;
  teamId: string;
  teamName: string;
  colourHex: string;
  x: number;
  y: number;
  kind: TokenPositionKind;
  groupSize: number;
}

export default function Board({
  teams,
  activeHouseIndices,
  currentTeamId = null,
  legalMoves = [],
  selectedTokenId = null,
  onTokenClick,
  highlightedTokenIds = [],
  lastMovedTokenId = null,
}: BoardProps) {
  const activeHouses = useMemo(() => {
    if (activeHouseIndices && activeHouseIndices.length > 0) return new Set(activeHouseIndices);
    if (teams.length > 0) return new Set(teams.map((team) => team.house_index));
    return new Set(HOUSES.map((house) => house.index));
  }, [activeHouseIndices, teams]);

  const movableTokenIds = useMemo(
    () => new Set(legalMoves.map((move) => move.token_id)),
    [legalMoves],
  );

  const teamHouseIndex = useMemo(
    () => new Map(teams.map((team) => [team.id, team.house_index])),
    [teams],
  );

  const targets = useMemo(() => {
    const seen = new Set<string>();
    return legalMoves.flatMap((move) => {
      const houseIndex = teamHouseIndex.get(move.team_id) ?? 0;
      const destination =
        move.to_state === "MAIN_TRACK" && move.to_cell !== null
          ? trackCellAt(move.to_cell).center
          : move.to_state === "HOME_LANE" || move.to_state === "FINISHED"
            ? laneCellAt(
                houseIndex,
                move.to_state === "FINISHED"
                  ? HOME_LANE_LENGTH - 1
                  : move.to_lane_index ?? 0,
              ).center
            : undefined;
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
  }, [legalMoves, teamHouseIndex, teams]);

  const placedTokens = useMemo<PlacedToken[]>(() => {
    const groups = new Map<string, Array<{
      token: TokenView;
      teamId: string;
      teamName: string;
      colourHex: string;
      kind: TokenPositionKind;
      x: number;
      y: number;
    }>>();

    for (const team of teams) {
      for (const token of team.tokens) {
        const position = tokenPosition(team.house_index, token);
        const bucket = groups.get(position.groupKey) ?? [];
        bucket.push({
          token,
          teamId: team.id,
          teamName: team.name,
          colourHex: team.colour_hex,
          kind: position.kind,
          x: position.x,
          y: position.y,
        });
        groups.set(position.groupKey, bucket);
      }
    }

    const placed: PlacedToken[] = [];
    for (const bucket of groups.values()) {
      bucket.forEach((entry, ordinal) => {
        const stacked = bucket.length > 1 && (entry.kind === "track" || entry.kind === "lane" || entry.kind === "finished");
        const offset = stacked ? stackOffset(ordinal, bucket.length, 5) : { x: 0, y: 0 };
        placed.push({ ...entry, x: entry.x + offset.x, y: entry.y + offset.y, groupSize: bucket.length });
      });
    }
    return placed;
  }, [teams]);

  const highlighted = new Set(highlightedTokenIds);

  return (
    <svg
      className="arena-board"
      viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
      role="img"
      aria-label="Ludo Battle Arena board"
      data-testid="arena-board"
    >
      <BoardHouses activeHouseIndices={activeHouses} currentTeamId={currentTeamId} teams={teams} />
      <BoardCells activeHouseIndices={activeHouses} />
      <BoardCenter activeHouseIndices={activeHouses} />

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
        const { token, teamId, teamName, colourHex, x, y, kind } = placed;
        const movable = movableTokenIds.has(token.id);
        const selected = selectedTokenId === token.id;
        const isHighlighted = highlighted.has(token.id);
        const isLastMoved = lastMovedTokenId === token.id;
        const radius = kind === "base" ? 8.2 : 8;
        const classes = [
          "token",
          `token--${kind}`,
          movable ? "token--movable" : "",
          selected ? "token--selected" : "",
          isHighlighted ? "token--captured" : "",
          isLastMoved ? "token--moved" : "",
        ].filter(Boolean).join(" ");
        const interactive = movable && typeof onTokenClick === "function";
        return (
          <g
            key={token.id}
            className={classes}
            data-testid="token"
            data-token-id={token.id}
            data-team-id={teamId}
            data-token-index={token.index}
            data-token-state={token.state}
            data-cell={token.cell ?? undefined}
            transform={`translate(${x} ${y})`}
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={`${teamName} token ${token.index + 1} (${token.state.toLowerCase().replace("_", " ")})`}
            onClick={interactive ? () => onTokenClick?.(teamId, token.index) : undefined}
            onKeyDown={interactive ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onTokenClick?.(teamId, token.index);
              }
            } : undefined}
          >
            {(movable || selected) && (
              <circle
                r={radius + 4}
                className={selected ? "token-halo token-halo--selected" : "token-halo"}
                fill="none"
                stroke={selected ? "#ffe9b0" : colourHex}
                strokeWidth={selected ? 2.6 : 1.8}
              />
            )}
            {kind === "finished" && (
              <circle r={radius + 2.5} fill="none" stroke="#f7d67a" strokeWidth={1.8} />
            )}
            <circle r={radius} fill={colourHex} stroke="#fff8e7" strokeWidth={1.6} />
            <circle r={radius - 2.5} fill="rgba(8,7,20,.24)" />
            <circle cx={-radius * 0.3} cy={-radius * 0.34} r={radius * 0.24} fill="rgba(255,255,255,.38)" />
            <text x={0} y={3} textAnchor="middle" className="token__label" fill="#fffdf7">
              {kind === "finished" ? "★" : token.index + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}