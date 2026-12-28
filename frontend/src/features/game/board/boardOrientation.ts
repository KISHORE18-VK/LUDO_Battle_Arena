/* Viewer-anchored board orientation.
 *
 * The board is rendered as one rigid unit rotated around its exact centre in
 * 60-degree steps so the viewer's own house sits at the bottom sector (the
 * canonical corridor axis pointing down at 90 degrees in SVG coordinates).
 *
 * Everything here is pure and view-only: logical cells, token IDs, track
 * progress, house indices and game rules are never changed. Canonical geometry
 * (rotationDegrees = 0) stays byte-for-byte/coordinate-equivalent to the
 * original layout.
 */

import {
  BOARD_CENTER,
  HOUSE_CORRIDOR_ANGLES,
  HOUSE_GEOMETRIES,
  type BoardPolygon,
  type Point,
} from "./boardGeometry";
import { trackCellAt } from "./boardLayout";
import { laneCellAt } from "./homeLaneLayout";

/** Corridor axis of the canonical bottom sector (downwards in SVG space). */
export const VIEWER_BOTTOM_AXIS_DEGREES = 90;
/** Viewer orientation only ever rotates in whole sector steps. */
export const ORIENTATION_STEP_DEGREES = 60;

export interface ResolvedBoardOrientation {
  /** Resolved local viewer house index 0..5, or null when unknown/spectating. */
  readonly viewerHouseIndex: number | null;
  /** Clockwise SVG rotation around BOARD_CENTER in degrees (multiple of 60). */
  readonly rotationDegrees: number;
}

export interface OrientationTeamLike {
  readonly id?: string | null;
  readonly house_index?: number | null;
  readonly players?: readonly {
    readonly id?: string | null;
    readonly player_id?: string | null;
  }[];
  readonly seats?: readonly { readonly player_id?: string | null }[];
}

export interface OrientationPlayerLike {
  readonly id?: string | null;
  readonly player_id?: string | null;
  readonly team_id?: string | null;
}

export interface ViewerHouseResolutionInput {
  readonly teams?: readonly OrientationTeamLike[];
  readonly viewerPlayerId?: string | null;
  readonly localMode?: boolean;
  /** Chosen/primary local house in pass-and-play setup, when there is one. */
  readonly localHouseIndex?: number | null;
  /** Match-level player seats (fallback when team.players is unavailable). */
  readonly players?: readonly OrientationPlayerLike[];
}

/** Normalize any finite angle into [0, 360). Invalid input falls back to 0. */
export function normalizeDegrees(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const normalized = ((degrees % 360) + 360) % 360;
  return Object.is(normalized, -0) ? 0 : normalized;
}

/** True for a valid logical house index (0..5). */
export function isValidHouseIndex(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < HOUSE_CORRIDOR_ANGLES.length
  );
}

/**
 * Rotation (clockwise degrees around the board centre) that moves a house's
 * outward corridor axis onto the bottom sector's 90-degree axis.
 * Invalid/missing houses fall back to canonical 0 degrees.
 */
export function rotationDegreesForHouse(houseIndex: number | null | undefined): number {
  if (!isValidHouseIndex(houseIndex)) return 0;
  return normalizeDegrees(
    VIEWER_BOTTOM_AXIS_DEGREES - HOUSE_CORRIDOR_ANGLES[houseIndex],
  );
}

/** Sector shift (0..5) for a house; visual sector = (canonical + shift) % 6. */
export function sectorShiftForHouse(houseIndex: number | null | undefined): number {
  return Math.round(rotationDegreesForHouse(houseIndex) / ORIENTATION_STEP_DEGREES);
}

/** Inverse rotation for undoing a view rotation. */
export function invertBoardRotation(rotationDegrees: number): number {
  return normalizeDegrees(-rotationDegrees);
}

const EXACT_TRIG: Readonly<Record<number, readonly [number, number]>> = {
  0: [1, 0],
  60: [0.5, Math.sqrt(3) / 2],
  120: [-0.5, Math.sqrt(3) / 2],
  180: [-1, 0],
  240: [-0.5, -Math.sqrt(3) / 2],
  300: [0.5, -Math.sqrt(3) / 2],
};

function roundCoordinate(value: number): number {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function cosSinDegrees(degrees: number): readonly [number, number] {
  const exact = EXACT_TRIG[degrees];
  if (exact) return exact;
  const radians = (degrees * Math.PI) / 180;
  return [Math.cos(radians), Math.sin(radians)];
}

/**
 * Rotate a board-space point around the exact board centre.
 * Canonical 0 degrees returns the same coordinates exactly.
 */
export function rotateBoardPoint(point: Point, rotationDegrees: number): Point {
  const normalized = normalizeDegrees(rotationDegrees);
  if (normalized === 0) return { x: point.x, y: point.y };
  const [cos, sin] = cosSinDegrees(normalized);
  const dx = point.x - BOARD_CENTER.x;
  const dy = point.y - BOARD_CENTER.y;
  return {
    x: roundCoordinate(BOARD_CENTER.x + dx * cos - dy * sin),
    y: roundCoordinate(BOARD_CENTER.y + dx * sin + dy * cos),
  };
}

/** Rotate a list of board-space points around the board centre. */
export function rotateBoardPoints<T extends Point>(
  points: readonly T[],
  rotationDegrees: number,
): Point[] {
  if (normalizeDegrees(rotationDegrees) === 0) {
    return points.map((point) => ({ x: point.x, y: point.y }));
  }
  return points.map((point) => rotateBoardPoint(point, rotationDegrees));
}

/** Rotate a polygon's vertices around the board centre. */
export function rotateBoardPolygon(
  polygon: BoardPolygon,
  rotationDegrees: number,
): BoardPolygon {
  if (normalizeDegrees(rotationDegrees) === 0) return polygon;
  return polygon.map((point) => rotateBoardPoint(point, rotationDegrees));
}

/** Rotate a board-space offset (unpivoted vector). */
export function rotateBoardOffset(point: Point, rotationDegrees: number): Point {
  const normalized = normalizeDegrees(rotationDegrees);
  if (normalized === 0) return { x: point.x, y: point.y };
  const [cos, sin] = cosSinDegrees(normalized);
  return {
    x: roundCoordinate(point.x * cos - point.y * sin),
    y: roundCoordinate(point.x * sin + point.y * cos),
  };
}

function isKnownPlayerId(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * Resolve the local viewer's logical house index.
 *
 * - Pass-and-play: use the explicit primary/chosen local house when supplied;
 *   with a single team that house is unambiguous. Hot-seat with multiple
 *   local houses and no explicit anchor falls back to canonical orientation.
 * - Online: find the team containing the authenticated viewer player id via
 *   team players, seats or the match player list.
 * - Spectator / missing identity / invalid data: null (canonical 0 degrees).
 */
export function resolveViewerHouseIndex(
  input: ViewerHouseResolutionInput,
): number | null {
  if (input.localMode && isValidHouseIndex(input.localHouseIndex)) {
    return input.localHouseIndex;
  }

  const teams = input.teams ?? [];
  if (input.localMode) {
    if (teams.length === 1 && isValidHouseIndex(teams[0].house_index)) {
      return teams[0].house_index;
    }
    return null;
  }

  const viewerPlayerId = input.viewerPlayerId;
  if (!isKnownPlayerId(viewerPlayerId)) return null;

  for (const team of teams) {
    const inPlayers = team.players?.some(
      (player) => player.id === viewerPlayerId || player.player_id === viewerPlayerId,
    );
    const inSeats = team.seats?.some((seat) => seat.player_id === viewerPlayerId);
    if (inPlayers || inSeats) {
      return isValidHouseIndex(team.house_index) ? team.house_index : null;
    }
  }

  const matchSeat = input.players?.find(
    (player) => player.player_id === viewerPlayerId || player.id === viewerPlayerId,
  );
  if (matchSeat?.team_id) {
    const team = teams.find((candidate) => candidate.id === matchSeat.team_id);
    if (team && isValidHouseIndex(team.house_index)) return team.house_index;
  }

  return null;
}

/** Resolve both the viewer house and its pure board rotation. */
export function resolveBoardOrientation(
  input: ViewerHouseResolutionInput,
): ResolvedBoardOrientation {
  const viewerHouseIndex = resolveViewerHouseIndex(input);
  return {
    viewerHouseIndex,
    rotationDegrees: rotationDegreesForHouse(viewerHouseIndex),
  };
}

/* --------------------- shared logical -> visual anchors -------------------- */

/** Visual centre of a logical main-track cell under a view rotation. */
export function logicalCellVisualPoint(cell: number, rotationDegrees = 0): Point {
  return rotateBoardPoint(trackCellAt(cell).center, rotationDegrees);
}

/** Visual centre of a private lane cell (0..4 cells, 5 finish). */
export function visualLaneCellCenter(
  houseIndex: number,
  laneIndex: number,
  rotationDegrees = 0,
): Point {
  return rotateBoardPoint(laneCellAt(houseIndex, laneIndex).center, rotationDegrees);
}

/** Visual anchor of a house base slot. */
export function visualBaseSlot(
  houseIndex: number,
  slotIndex: number,
  rotationDegrees = 0,
): Point {
  const house = HOUSE_GEOMETRIES[houseIndex] ?? HOUSE_GEOMETRIES[0];
  const slot = house.slots[slotIndex] ?? house.slots[0];
  return rotateBoardPoint(slot, rotationDegrees);
}

/** Visual polygon of a house wedge. */
export function visualHousePolygon(
  houseIndex: number,
  rotationDegrees = 0,
): BoardPolygon {
  const house = HOUSE_GEOMETRIES[houseIndex] ?? HOUSE_GEOMETRIES[0];
  return rotateBoardPolygon(house.polygon, rotationDegrees);
}
