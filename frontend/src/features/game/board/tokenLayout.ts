/* Centralised, pure token layout calculator.

Given the kind of a shared board cell and every token authorised to occupy it,
this module returns a non-overlapping per-token position (relative to the cell
centre) and a display scale.  It is deliberately free of React and of any
animation state: the visual layer calls it during render and keeps token IDs as
the stable React keys.

The board geometry (cell size, house cells, star cells) is never changed here;
the layout adapts to the existing cells.
*/

import { isStartCell, isStarCell } from "@/game/board";
import { CELL_SIZE } from "./boardGeometry";

export type CellKind = "normal" | "star" | "start" | "lane" | "extra" | "base" | "finish";

export interface OccupantInput {
  /** Authoritative token id (stable React key). */
  readonly tokenId: string;
  readonly teamId: string;
  /** Token index within its team (stable ordering within a cell). */
  readonly index: number;
}

export interface TokenLayoutEntry {
  readonly tokenId: string;
  readonly teamId: string;
  /** Offset X from the cell centre, in board units. */
  readonly x: number;
  /** Offset Y from the cell centre, in board units. */
  readonly y: number;
  /** Display scale relative to a single full-size coin (1.0). */
  readonly scale: number;
}

export interface TokenLayoutOptions {
  readonly cellKind: CellKind;
  readonly tokens: readonly OccupantInput[];
  /** Cell dimension in board units (defaults to the canonical cell size). */
  readonly cellSize?: number;
}

/** Natural coin diameter assumed when converting layout diameters to scale. */
const NATURAL_COIN_SHARE = 0.72;

/** Conservative diameter share used for multi-coin cells. */
const MULTI_COIN_PAD = 0.72;

function scaleForDiameter(diameterShare: number, cellSize: number): number {
  return (diameterShare * cellSize) / (NATURAL_COIN_SHARE * cellSize);
}

/** One occupant: centred, full size. */
function singleEntry(token: OccupantInput): TokenLayoutEntry {
  return { tokenId: token.tokenId, teamId: token.teamId, x: 0, y: 0, scale: 1 };
}

/** Normal (non-safe, non-start) track cell: one team only, up to four coins. */
function normalLayout(tokens: readonly OccupantInput[], cellSize: number): TokenLayoutEntry[] {
  const n = tokens.length;
  if (n === 1) return tokens.map(singleEntry);
  let scale: number;
  const positions: [number, number][] = [];
  if (n === 2) {
    scale = scaleForDiameter(0.40, cellSize);
    positions.push([-8, 0], [8, 0]);
  } else if (n === 3) {
    scale = scaleForDiameter(0.33, cellSize);
    positions.push([-6, -5], [6, -5], [0, 6]);
  } else {
    // n === 4: 2x2 grid (normal cells never hold more than one team's four coins).
    scale = scaleForDiameter(0.28, cellSize);
    positions.push([-5, -5], [5, -5], [-5, 5], [5, 5]);
  }
  return tokens.map((token, ordinal) => {
    const [x, y] = positions[ordinal] ?? [0, 0];
    return { tokenId: token.tokenId, teamId: token.teamId, x, y, scale };
  });
}

/** Star or starting-position track cell: shared by all teams, up to 24 coins.
 *
 * Six visually distinct vertical team groups (one column per team), up to four
 * coins per group.  Columns are separated by more than a coin diameter so no
 * two coins ever overlap, and every coin stays inside the cell boundary.
 */
function sharedTeamLayout(tokens: readonly OccupantInput[], cellSize: number): TokenLayoutEntry[] {
  const columns = 6;
  const rows = 4;
  const half = cellSize / 2;
  const colWidth = cellSize / columns;
  const rowHeight = cellSize / rows;
  const diameterShare = MULTI_COIN_PAD * Math.min(colWidth, rowHeight) / cellSize;
  const scale = scaleForDiameter(diameterShare, cellSize);

  const byTeam = new Map<string, OccupantInput[]>();
  for (const token of tokens) {
    const bucket = byTeam.get(token.teamId) ?? [];
    bucket.push(token);
    byTeam.set(token.teamId, bucket);
  }

  const entries: TokenLayoutEntry[] = [];
  const teamIds = [...byTeam.keys()].sort();
  teamIds.forEach((teamId, columnIndex) => {
    const teamTokens = byTeam.get(teamId)!.sort((a, b) => a.index - b.index);
    const cx = -half + colWidth / 2 + columnIndex * colWidth;
    teamTokens.slice(0, rows).forEach((token, rowIndex) => {
      const cy = -half + rowHeight / 2 + rowIndex * rowHeight;
      entries.push({ tokenId: token.tokenId, teamId: token.teamId, x: cx, y: cy, scale });
    });
  });
  return entries;
}

/** Private lane or finish cell: a small cluster around the dedicated position. */
function clusterLayout(
  tokens: readonly OccupantInput[],
  cellSize: number,
): TokenLayoutEntry[] {
  const n = tokens.length;
  if (n === 1) return tokens.map(singleEntry);
  const scale = scaleForDiameter(0.30, cellSize);
  const radius = 7;
  const positions: [number, number][] = [];
  if (n === 2) {
    positions.push([0, -radius], [0, radius]);
  } else if (n === 3) {
    positions.push([0, -radius], [-radius, 0.6 * radius], [radius, 0.6 * radius]);
  } else {
    positions.push([-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]);
  }
  return tokens.map((token, ordinal) => {
    const [x, y] = positions[ordinal] ?? [0, 0];
    return { tokenId: token.tokenId, teamId: token.teamId, x, y, scale };
  });
}

/**
 * Inserted extra home-path cells are smaller (16.5 vs 29.5 board units), so
 * their tokens are scaled to keep the whole halo/ring inside the cell without
 * overlapping the neighbouring extra cell or the finish token.
 */
function extraLayout(tokens: readonly OccupantInput[]): TokenLayoutEntry[] {
  const n = tokens.length;
  if (n === 1) {
    return tokens.map((token) => ({ ...singleEntry(token), scale: 0.58 }));
  }
  if (n === 2) {
    const positions: [number, number][] = [[0, -4], [0, 4]];
    return tokens.map((token, ordinal) => ({
      tokenId: token.tokenId,
      teamId: token.teamId,
      x: positions[ordinal][0],
      y: positions[ordinal][1],
      scale: 0.28,
    }));
  }
  const positions: [number, number][] =
    n === 3
      ? [[0, -4], [-4, 4], [4, 4]]
      : [[-4, -4], [4, -4], [-4, 4], [4, 4]];
  return tokens.map((token, ordinal) => {
    const [x, y] = positions[ordinal] ?? [0, 0];
    return {
      tokenId: token.tokenId,
      teamId: token.teamId,
      x,
      y,
      scale: 0.24,
    };
  });
}

/** Pure layout calculation for every occupant of one shared cell. */
export function computeTokenLayout(options: TokenLayoutOptions): TokenLayoutEntry[] {
  const { cellKind, tokens, cellSize = CELL_SIZE } = options;
  const n = tokens.length;
  if (n === 0) return [];
  if (cellKind === "extra") return extraLayout(tokens);
  if (n === 1) return tokens.map(singleEntry);

  switch (cellKind) {
    case "normal":
      return normalLayout(tokens, cellSize);
    case "star":
    case "start":
      return sharedTeamLayout(tokens, cellSize);
    case "lane":
    case "finish":
      return clusterLayout(tokens, cellSize);
    case "base":
    default:
      return tokens.map(singleEntry);
  }
}

/** Resolve the visual cell kind for a main-track cell index. */
export function cellKindForTrackCell(cell: number): CellKind {
  if (isStarCell(cell)) return "star";
  if (isStartCell(cell)) return "start";
  return "normal";
}
