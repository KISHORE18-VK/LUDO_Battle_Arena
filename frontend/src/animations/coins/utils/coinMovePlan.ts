/* Translates authoritative movement events + `steps` payloads into board-space
 * paths. The visual layer never derives a destination from the dice value:
 * every cell the miniature visits comes from the engine-emitted `steps` array
 * in order. */

import type { EventView, MoveStepView, TokenView } from "@/types";
import {
  HOME_ENTRY_PROGRESS,
  HOME_LANE_LENGTH,
  HOUSES,
  LANE_PROGRESS_OFFSET,
  TRACK_CELL_COUNT,
} from "@/game/board";
import { HOUSE_GEOMETRIES } from "@/features/game/board/boardGeometry";
import { laneCellAt } from "@/features/game/board/homeLaneLayout";
import { trackCellAt } from "@/features/game/board/boardLayout";
import type { CoinBoardPoint } from "./coinPathAnimator";

export const MOVEMENT_EVENT_TYPES = [
  "TokenExitedBase",
  "TokenEnteredHomeLane",
  "TokenMoved",
] as const;

export type MovementEventType = (typeof MOVEMENT_EVENT_TYPES)[number];

const MOVEMENT_EVENT_SET: ReadonlySet<string> = new Set(MOVEMENT_EVENT_TYPES);

export function isMovementEvent(event: EventView): boolean {
  return MOVEMENT_EVENT_SET.has(event.type);
}

/** Validates one `steps` entry emitted by the backend/local engine. */
export function isValidMoveStep(value: unknown): value is MoveStepView {
  if (!value || typeof value !== "object") return false;
  const step = value as Record<string, unknown>;
  if (
    typeof step.progress !== "number" ||
    !Number.isFinite(step.progress) ||
    step.progress < 0
  ) {
    return false;
  }
  if (step.state === "MAIN_TRACK") {
    return (
      typeof step.cell === "number" &&
      Number.isFinite(step.cell) &&
      (step.lane_index === null || step.lane_index === undefined)
    );
  }
  if (step.state === "HOME_LANE" || step.state === "FINISHED") {
    return (
      typeof step.lane_index === "number" &&
      Number.isFinite(step.lane_index) &&
      (step.cell === null || step.cell === undefined)
    );
  }
  return false;
}

/** Returns the authoritative ordered steps of a movement event, or null. */
export function readMoveSteps(event: EventView): MoveStepView[] | null {
  if (!isMovementEvent(event)) return null;
  const raw = event.payload.steps;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (!raw.every(isValidMoveStep)) return null;
  return raw as MoveStepView[];
}

/** Board-pixel centre for one authoritative step. */
export function stepBoardPoint(
  houseIndex: number,
  step: MoveStepView,
): CoinBoardPoint {
  if (step.state === "MAIN_TRACK" && typeof step.cell === "number") {
    const center = trackCellAt(step.cell).center;
    return { x: center.x, y: center.y };
  }
  const rawLane =
    step.state === "FINISHED"
      ? HOME_LANE_LENGTH - 1
      : Number.isFinite(step.lane_index)
        ? Number(step.lane_index)
        : 0;
  const laneIndex = Math.max(0, Math.min(HOME_LANE_LENGTH - 1, rawLane));
  const center = laneCellAt(houseIndex, laneIndex).center;
  return { x: center.x, y: center.y };
}

/** Board-pixel centre of a house's base slot for a token index. */
export function baseSlotBoardPoint(
  houseIndex: number,
  tokenIndex: number,
): CoinBoardPoint {
  const house = HOUSE_GEOMETRIES[houseIndex] ?? HOUSE_GEOMETRIES[0];
  const slot = house.slots[tokenIndex] ?? house.slots[0];
  return { x: slot.x, y: slot.y };
}

/** Board-pixel origin of a movement event (previous cell or base slot). */
export function originBoardPoint(
  houseIndex: number,
  event: EventView,
  tokenIndex: number,
): CoinBoardPoint | null {
  const payload = event.payload;
  if (event.type === "TokenExitedBase") {
    return baseSlotBoardPoint(houseIndex, tokenIndex);
  }

  const fromProgress =
    typeof payload.from_progress === "number" &&
    Number.isFinite(payload.from_progress)
      ? payload.from_progress
      : null;
  if (fromProgress === null) {
    // An ordinary move always includes from_progress. Without it the visual
    // layer cannot know a truthful origin, so refuse rather than guess.
    return null;
  }

  if (fromProgress <= HOME_ENTRY_PROGRESS) {
    const startCell = HOUSES[houseIndex]?.startCell ?? HOUSES[0].startCell;
    const fromCell =
      typeof payload.from_cell === "number" && Number.isFinite(payload.from_cell)
        ? payload.from_cell
        : (startCell + fromProgress) % TRACK_CELL_COUNT;
    const center = trackCellAt(fromCell).center;
    return { x: center.x, y: center.y };
  }

  const laneIndex = Math.max(
    0,
    Math.min(HOME_LANE_LENGTH - 1, fromProgress - LANE_PROGRESS_OFFSET),
  );
  const center = laneCellAt(houseIndex, laneIndex).center;
  return { x: center.x, y: center.y };
}

export interface ResolvedCoinMove {
  readonly eventSeq: number;
  readonly eventType: MovementEventType;
  readonly tokenId: string;
  readonly teamId: string;
  readonly tokenIndex: number;
  readonly steps: readonly MoveStepView[];
  readonly from: CoinBoardPoint;
  /** Ordered destination centres: `cells.length === steps.length`. */
  readonly cells: readonly CoinBoardPoint[];
  readonly toState: string;
  readonly toProgress: number;
}

/**
 * Resolve one authoritative movement event for a house into a board-space
 * path. Returns null for malformed/incomplete payloads (never guesses a path).
 */
export function resolveCoinMove(
  houseIndex: number,
  event: EventView,
  tokenIndexFallback = 0,
): ResolvedCoinMove | null {
  if (!isMovementEvent(event)) return null;
  if (typeof event.seq !== "number" || !Number.isFinite(event.seq)) return null;
  const payload = event.payload;
  const tokenId = payload.token_id;
  const teamId = payload.team_id;
  if (typeof tokenId !== "string" || tokenId.length === 0) return null;
  if (typeof teamId !== "string" || teamId.length === 0) return null;

  const steps = readMoveSteps(event);
  if (!steps) return null;

  const tokenIndex =
    typeof payload.token_index === "number" && Number.isFinite(payload.token_index)
      ? Math.trunc(payload.token_index)
      : tokenIndexFallback;

  const from = originBoardPoint(houseIndex, event, tokenIndex);
  if (!from) return null;

  const lastStep = steps[steps.length - 1];
  // The payload summary must agree with the ordered steps it carries.
  if (typeof payload.to_state === "string" && payload.to_state !== lastStep.state) {
    return null;
  }
  if (
    typeof payload.to_progress === "number" &&
    Number.isFinite(payload.to_progress) &&
    payload.to_progress !== lastStep.progress
  ) {
    return null;
  }

  return {
    eventSeq: event.seq,
    eventType: event.type as MovementEventType,
    tokenId,
    teamId,
    tokenIndex,
    steps,
    from,
    cells: steps.map((step) => stepBoardPoint(houseIndex, step)),
    toState: lastStep.state,
    toProgress: lastStep.progress,
  };
}

/** True when the token's current authoritative state is the move destination. */
export function tokenMatchesMoveDestination(
  token: TokenView,
  move: { readonly steps: readonly MoveStepView[] },
): boolean {
  const lastStep = move.steps[move.steps.length - 1];
  if (!lastStep) return false;
  if (token.state !== lastStep.state) return false;
  if (token.progress !== lastStep.progress) return false;
  if (lastStep.state === "MAIN_TRACK" && token.cell !== lastStep.cell) {
    return false;
  }
  return true;
}

/** Find an existing token in the authoritative state by team + token id. */
export function findStateToken(
  teams: readonly { id: string; tokens: readonly TokenView[] }[],
  teamId: string,
  tokenId: string,
): TokenView | null {
  const team = teams.find((candidate) => candidate.id === teamId);
  if (!team) return null;
  return team.tokens.find((token) => token.id === tokenId) ?? null;
}
