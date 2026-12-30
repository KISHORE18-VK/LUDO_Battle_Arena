/* Deterministic AI chooser for offline pass-and-play (and local bots).

Mirrors the server heuristics in `backend/app/game_engine/six_house/ai.py`.
The bot only ever chooses among legal moves already produced by
`localEngine`; it never invents rules.  Scoring is pure and deterministic:
finish > capture > leave base > enter lane > progress > safe placement, with
penalties for friendly fire and landing within striking range of opponents. */

import type { LegalMove, LocalMatchView, TeamView } from "@/types";
import {
  HOUSES,
  TRACK_CELL_COUNT,
  isSafePosition,
  isSharedSafeCell,
} from "./board";
import { computeLocalLegalMoves } from "./localEngine";

export type LocalBotAction =
  | { kind: "roll" }
  | { kind: "move"; move: LegalMove }
  | { kind: "skip" };

function houseStart(team: TeamView): number {
  return (HOUSES[team.house_index] ?? HOUSES[0]).startCell;
}

function opponentPositions(
  match: LocalMatchView,
  teamId: string,
): Array<{ cell: number; progress: number }> {
  const positions: Array<{ cell: number; progress: number }> = [];
  for (const team of match.state?.teams ?? []) {
    if (team.id === teamId || team.abandoned) continue;
    const start = houseStart(team);
    for (const token of team.tokens) {
      if (token.state === "MAIN_TRACK" && token.progress !== null) {
        positions.push({
          cell: (start + token.progress) % TRACK_CELL_COUNT,
          progress: token.progress,
        });
      }
    }
  }
  return positions;
}

export function scoreLocalMove(
  match: LocalMatchView,
  move: LegalMove,
  opponents?: Array<{ cell: number; progress: number }>,
): number {
  const team = match.state?.teams.find((candidate) => candidate.id === move.team_id);
  if (!team) return Number.NEGATIVE_INFINITY;
  const opponentList = opponents ?? opponentPositions(match, team.id);
  let score = 0;

  // 1. Finishing / completing the team is the strongest objective.
  if (move.finishes) {
    score += 1100;
    if (team.finished_count >= team.tokens.length - 1) score += 650;
  }

  // 2. Captures swing momentum and earn a bonus roll.
  for (const capture of move.captures) {
    if (capture.kind === "FRIENDLY_FIRE") {
      score -= 700 + capture.from_progress * 2.5;
    } else {
      score += 280 + capture.from_progress * 2.5;
    }
  }

  // 3. Activating tokens from base is worth more when few tokens are out.
  if (move.exits_base) {
    const activeTokens = team.tokens.filter(
      (token) => token.state !== "BASE" && token.state !== "FINISHED",
    ).length;
    score += 180 + Math.max(0, 2 - activeTokens) * 45;
  }

  // 4. Entering the private lane / advancing through it is safer progress.
  if (move.enters_lane) {
    score += 105;
  } else if (move.from_state === "HOME_LANE") {
    score += 40;
  }

  // 5. General progress (prefer moving tokens closer to home).
  if (move.to_progress !== null) {
    if (move.from_progress !== null) {
      score += Math.max(0, move.to_progress - move.from_progress) * 0.9;
    }
    score += move.to_progress * 0.05;
  }

  // 6. Positional safety on the main track.
  if (move.to_cell !== null) {
    const landingSafe =
      isSharedSafeCell(move.to_cell) || isSafePosition(move.to_cell, team.id);
    if (landingSafe) {
      score += 65;
    } else {
      const fromSafe =
        move.from_cell !== null &&
        (isSharedSafeCell(move.from_cell) || isSafePosition(move.from_cell, team.id));
      if (fromSafe) score -= 30;
      let threats = 0;
      for (const opponent of opponentList) {
        const distance =
          (move.to_cell - opponent.cell + TRACK_CELL_COUNT) % TRACK_CELL_COUNT;
        if (distance >= 1 && distance <= 6) {
          threats += (7 - distance) / 6;
        }
      }
      if (threats > 0) {
        // Losing a deeply progressed token hurts more than a fresh one.
        const value = (move.to_progress ?? 0) + 15;
        score -= threats * value * 1.5;
      }
    }
  }

  return score;
}

export function chooseLocalMove(match: LocalMatchView): LegalMove | null {
  const state = match.state;
  if (!state || state.status === "COMPLETED") return null;
  if (state.phase !== "AWAITING_MOVE" || state.dice_value === null) return null;
  const moves =
    match.legal_moves.length > 0
      ? match.legal_moves
      : computeLocalLegalMoves(
          state.teams,
          state.current_team_id,
          state.dice_value,
          state.phase,
          state.friendly_fire,
        );
  if (moves.length === 0) return null;
  const scored = moves.map((move) => ({
    move,
    score: scoreLocalMove(match, move),
    progress: move.to_progress ?? -1,
  }));
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.progress - a.progress ||
      a.move.token_index - b.move.token_index,
  );
  return scored[0].move;
}

export function chooseLocalBotAction(match: LocalMatchView): LocalBotAction | null {
  const state = match.state;
  if (!state || state.status !== "IN_PROGRESS") return null;
  if (state.phase === "AWAITING_ROLL") return { kind: "roll" };
  if (state.phase === "AWAITING_MOVE") {
    const move = chooseLocalMove(match);
    return move ? { kind: "move", move } : { kind: "skip" };
  }
  return null;
}

/** True when `playerId` in this local match is AI-controlled. */
export function localPlayerIsBot(
  match: LocalMatchView | null,
  playerId: string | null | undefined,
): boolean {
  if (!match || !playerId) return false;
  const player = match.players.find((candidate) => candidate.player_id === playerId);
  if (player?.is_bot) return true;
  for (const team of match.state?.teams ?? match.teams ?? []) {
    const teamPlayer = team.players.find((candidate) => candidate.id === playerId);
    if (teamPlayer?.is_bot) return true;
  }
  return false;
}

/** True when the scheduled local player is a bot and the match is live. */
export function isLocalBotTurn(match: LocalMatchView | null): boolean {
  const state = match?.state;
  if (!match || !state || state.status !== "IN_PROGRESS") return false;
  return localPlayerIsBot(match, state.current_player_id);
}
