/* Human-friendly formatting for events, clocks and labels. */

import type { EventView, HouseId, LegalMove, MatchView, PlacementRecord, TeamView } from "@/types";
import { HOUSES, HOUSE_BY_ID } from "./board";
import { characterForToken } from "@/animations/coins/characterRegistry";
import {
  selectCaptureLine,
  selectFriendlyFireLine,
} from "@/animations/coins/cinematics/captureDialogue";
import { tokenIndexFromTokenId } from "@/animations/coins/cinematics/cinematicTriggers";

export interface EventContext {
  playerName: (playerId: string | null | undefined) => string;
  teamName: (teamId: string | null | undefined) => string;
  /** Optional house lookup; when present, capture log lines quote the speaker. */
  teamHouseId?: (teamId: string | null | undefined) => HouseId | null;
}

export function createEventContext(
  match: Pick<MatchView, "players" | "teams">,
): EventContext {
  const players = new Map(match.players.map((p) => [p.player_id, p.display_name]));
  const teams = new Map(match.teams.map((t) => [t.id, t.name]));
  const teamHouses = new Map<string, HouseId>();
  for (const team of match.teams) {
    const direct = typeof team.house_id === "string" ? team.house_id : "";
    if (Object.prototype.hasOwnProperty.call(HOUSE_BY_ID, direct)) {
      teamHouses.set(team.id, direct as HouseId);
      continue;
    }
    if (typeof team.house_index === "number" && Number.isFinite(team.house_index)) {
      const house = HOUSES.find((candidate) => candidate.index === team.house_index);
      if (house) teamHouses.set(team.id, house.id);
    }
  }
  return {
    playerName: (id) => {
      if (!id) return "System";
      if (players.has(id)) return players.get(id) as string;
      if (id === "system") return "Arena clock";
      return id;
    },
    teamName: (id) => {
      if (!id) return "Unknown house";
      return teams.get(id) ?? id;
    },
    teamHouseId: (id) => (id ? teamHouses.get(id) ?? null : null),
  };
}

const REASON_LABELS: Record<string, string> = {
  NO_LEGAL_MOVE: "no legal move",
  THREE_CONSECUTIVE_SIXES: "three sixes in a row",
  DISCONNECT_TIMEOUT: "reconnect window expired",
  DECISION_TIMEOUT: "turn timer expired",
  TEAM_ABANDONED: "team abandoned",
  SKIP: "turn passed",
  SKIPPED: "turn passed",
  ACTION_RESOLVED: "action resolved",
  TEAM_COMPLETED: "all four tokens home",
  TIME_LIMIT: "time limit reached",
  ADMIN: "terminated by host",
  PLACEMENTS_DETERMINED: "all placements determined",
  NO_ACTIVE_TEAMS: "no active teams remain",
  ABANDONED: "team abandoned",
  PROGRESS: "ranked by progress",
  FINISHED: "all four tokens home",
  OFFLINE_ELIMINATION: "offline timeout",
  ALL_OFFLINE: "all players offline",
  NO_PROGRESS: "no-progress watchdog",
  WAITING_EXPIRED: "room expired",
  PLAYER_ELIMINATED: "player eliminated",
  PLAYER_ABANDONED: "player abandoned",
  ELIMINATED: "eliminated",
  REMAINING: "remaining tokens",
};

export function reasonLabel(reason: string | null | undefined): string {
  if (!reason) return "";
  return REASON_LABELS[reason] ?? reason.replace(/_/g, " ").toLowerCase();
}

const BONUS_SOURCE_LABELS: Record<string, string> = {
  SIX: "rolled a six",
  OPPONENT_CAPTURE: "captured a rival",
  FRIENDLY_FIRE_CAPTURE: "friendly-fire capture",
  FINISH: "token reached home",
  // Display aliases used by older summaries / fallback labels.
  CAPTURE: "captured a rival",
  FRIENDLY_FIRE: "friendly-fire capture",
};

export function bonusSourceLabel(source: string): string {
  return BONUS_SOURCE_LABELS[source] ?? source.replace(/_/g, " ").toLowerCase();
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readCaptureTokenIndex(
  payload: Record<string, unknown>,
  indexKeys: readonly string[],
  idKeys: readonly string[],
): number | null {
  for (const key of indexKeys) {
    const value = asNumber(payload[key]);
    if (value !== null) return Math.max(0, Math.trunc(value));
  }
  for (const key of idKeys) {
    const derived = tokenIndexFromTokenId(payload[key]);
    if (derived !== null) return Math.max(0, derived);
  }
  return null;
}

/**
 * Concise quoted character line appended to a capture's battle-log sentence
 * when the event carries token identity (capturer/victim token id or index).
 * Legacy payloads without token identity keep the exact historical sentence.
 */
function captureDialogueSuffix(
  event: EventView,
  ctx: EventContext,
  friendly: boolean,
): string {
  const payload = event.payload ?? {};
  const capturerIndex = readCaptureTokenIndex(
    payload,
    ["captured_by_token_index"],
    ["captured_by_token_id"],
  );
  const victimIndex = readCaptureTokenIndex(
    payload,
    ["captured_token_index", "token_index"],
    ["captured_token_id", "token_id"],
  );
  if (capturerIndex === null && victimIndex === null) return "";
  if (!ctx.teamHouseId) return "";

  const victimTeamId = asString(payload.captured_team_id ?? payload.team_id);
  const capturerTeamId =
    asString(payload.captured_by_team_id) ??
    (friendly ? victimTeamId : null);
  const capturerHouse = ctx.teamHouseId(capturerTeamId);
  if (!capturerHouse) return "";
  const victimHouse =
    (friendly ? capturerHouse : ctx.teamHouseId(victimTeamId)) ?? capturerHouse;

  const capturer = characterForToken(capturerHouse, capturerIndex ?? 0);
  const victim = characterForToken(victimHouse, victimIndex ?? 0);
  const seq =
    typeof event.seq === "number" && Number.isFinite(event.seq) ? event.seq : 0;
  const line = friendly
    ? selectFriendlyFireLine({
        houseId: capturerHouse,
        role: capturer.role,
        seq,
      })
    : selectCaptureLine({
        houseId: capturerHouse,
        role: capturer.role,
        victimRole: victim.role,
        victimHouseId: victimHouse,
        seq,
      });
  return ` “${line.text}” — ${line.speaker.displayName} (${line.speaker.houseName} ${line.speaker.roleLabel}).`;
}

/**
 * Convert an authoritative event into a sentence for the battle log.
 * Internal bookkeeping events return ``null`` and are hidden from the feed.
 */
export function describeEvent(event: EventView, ctx: EventContext): string | null {
  const p = event.payload ?? {};
  switch (event.type) {
    case "MatchStarted": {
      const count = asNumber(p.team_count);
      return count
        ? `The battle begins — ${count} houses enter the arena.`
        : "The battle begins.";
    }
    case "PlayerScheduled": {
      const round = asNumber(p.round);
      return `${ctx.playerName(asString(p.player_id))} is called to the dice${
        round ? ` (round ${round})` : ""
      }.`;
    }
    case "TurnStarted": {
      const round = asNumber(p.round);
      return `${ctx.playerName(asString(p.player_id))}'s turn${
        round ? ` — round ${round}` : ""
      }.`;
    }
    case "DiceRolled": {
      const dice = asNumber(p.dice) ?? "?";
      return `${ctx.playerName(asString(p.player_id))} rolled ${
        p.is_bonus_roll ? "a bonus " : "a "
      }${dice}.`;
    }
    case "TokenExitedBase": {
      const team = ctx.teamName(asString(p.team_id));
      const cell = asNumber(p.to_cell);
      return `${team} releases a token from base${cell !== null ? ` onto cell ${cell}` : ""}.`;
    }
    case "TokenMoved": {
      const team = ctx.teamName(asString(p.team_id));
      const from = asNumber(p.from_cell);
      const to = asNumber(p.to_cell);
      if (to === null) return `${team} advances a token.`;
      return `${team} advances a token${from !== null ? ` from cell ${from}` : ""} to cell ${to}.`;
    }
    case "TokenEnteredHomeLane": {
      const team = ctx.teamName(asString(p.team_id));
      const lane = asNumber(p.lane_index);
      if (p.finished) return `${team} enters the home lane and reaches the citadel!`;
      return `${team} enters the private home lane${lane !== null ? ` (step ${lane + 1}/6)` : ""}.`;
    }
    case "TokenFinished": {
      const team = ctx.teamName(asString(p.team_id));
      const count = asNumber(p.finished_count);
      const index = asNumber(p.token_index);
      return `${team} brings token ${index !== null ? index + 1 : ""} home${
        count !== null ? ` (${count}/4 finished)` : ""
      }.`.replace(/\s+/g, " ");
    }
    case "TokenCaptured": {
      const victim = ctx.teamName(asString(p.captured_team_id ?? p.team_id));
      const hunter = ctx.teamName(asString(p.captured_by_team_id));
      const cell = asNumber(p.cell);
      const sentence = `${hunter} captures a ${victim} token${
        cell !== null ? ` on cell ${cell}` : ""
      } and sends it back to base.`;
      return `${sentence}${captureDialogueSuffix(event, ctx, false)}`;
    }
    case "FriendlyFireCapture": {
      const victim = ctx.teamName(asString(p.captured_team_id ?? p.team_id));
      const hunter = ctx.teamName(asString(p.captured_by_team_id));
      const sentence = `${hunter} turns on a teammate — a ${victim} token is sent back to base!`;
      return `${sentence}${captureDialogueSuffix(event, ctx, true)}`;
    }
    case "BonusGranted": {
      const sources = Array.isArray(p.sources) ? (p.sources as string[]) : [];
      const reasons = sources.map(bonusSourceLabel).join(" & ");
      return `${ctx.playerName(asString(p.player_id))} earns an extra roll${
        reasons ? ` (${reasons})` : ""
      }.`;
    }
    case "TurnForfeited":
      return `${ctx.playerName(asString(p.player_id))} rolled three sixes in a row — turn forfeited.`;
    case "PlayerSkipped": {
      const reason = reasonLabel(asString(p.reason));
      return `${ctx.playerName(asString(p.player_id))}'s turn was skipped${
        reason ? ` (${reason})` : ""
      }.`;
    }
    case "OpportunityEnded": {
      const reason = reasonLabel(asString(p.reason));
      return `Turn ends${reason ? ` — ${reason}` : ""}.`;
    }
    case "TeamAbandoned": {
      const team = ctx.teamName(asString(p.team_id));
      return `${team} abandons the arena.`;
    }
    case "PlayerEliminated": {
      const player = ctx.playerName(asString(p.player_id));
      const reason = reasonLabel(asString(p.reason));
      return `${player} is eliminated${reason ? ` (${reason})` : ""} and now spectates.`;
    }
    case "PlayerAbandoned": {
      const player = ctx.playerName(asString(p.player_id));
      return `${player} abandons the battle${p.reason ? ` (${reasonLabel(asString(p.reason))})` : ""}.`;
    }
    case "MatchAbandoned": {
      const reason = reasonLabel(asString(p.reason));
      return `Battle abandoned with no contest${reason ? ` — ${reason}` : ""}.`;
    }
    case "TeamCompleted": {
      const team = ctx.teamName(asString(p.team_id));
      const place = asNumber(p.place);
      return `${team} brings all four tokens home${
        place ? ` and claims place #${place}` : ""
      }!`;
    }
    case "TeamPlaced": {
      const team = ctx.teamName(asString(p.team_id));
      const place = asNumber(p.place);
      const method = reasonLabel(asString(p.method));
      return `${team} is placed${place ? ` #${place}` : ""}${method ? ` (${method})` : ""}.`;
    }
    case "MatchFinished": {
      const reason = reasonLabel(asString(p.reason));
      return `Battle concluded${reason ? ` — ${reason}` : ""}.`;
    }
    case "PhaseChanged":
      return null;
    default:
      return null;
  }
}

export function formatRouteLabel(move: Pick<LegalMove, "route" | "exits_base" | "enters_lane" | "finishes">): string {
  if (move.exits_base) return "Leave base";
  if (move.finishes) return "Reach citadel";
  if (move.enters_lane) return "Enter home lane";
  switch (move.route) {
    case "BASE_EXIT":
      return "Leave base";
    case "MAIN_TRACK":
      return "Advance on track";
    case "ENTER_LANE":
      return "Enter home lane";
    case "HOME_LANE":
      return "Advance in lane";
    default:
      return "Advance";
  }
}

export function houseById(houseId: string | null | undefined) {
  if (!houseId) return HOUSES[0];
  return HOUSE_BY_ID[houseId as keyof typeof HOUSE_BY_ID] ?? HOUSES[0];
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatMinutes(seconds: number): string {
  if (seconds <= 0) return "Unlimited";
  const mins = Math.round(seconds / 60);
  return `${mins} min`;
}

export function formatSeconds(ms: number): string {
  return `${Math.max(0, Math.ceil(ms / 1000))}s`;
}

export function teamById(match: Pick<MatchView, "teams">, teamId: string | null | undefined): TeamView | undefined {
  if (!teamId) return undefined;
  return match.teams.find((team) => team.id === teamId);
}

export function placementTeamName(
  match: Pick<MatchView, "teams">,
  placement: PlacementRecord,
): string {
  return teamById(match, placement.team_id)?.name ?? placement.team_id;
}

/** Ranked placements including in-progress ordering when the match is live. */
export function liveStandings(match: Pick<MatchView, "teams" | "state">): TeamView[] {
  const state = match.state;
  if (!state) return match.teams;
  const order = new Map(state.team_order.map((id, index) => [id, index]));
  return [...state.teams].sort((a, b) => {
    const placedA = state.placements.find((p) => p.team_id === a.id)?.place;
    const placedB = state.placements.find((p) => p.team_id === b.id)?.place;
    if (placedA && placedB) return placedA - placedB;
    if (placedA) return -1;
    if (placedB) return 1;
    if (a.abandoned !== b.abandoned) return a.abandoned ? 1 : -1;
    if (b.finished_count !== a.finished_count) return b.finished_count - a.finished_count;
    if (b.progress_score !== a.progress_score) return b.progress_score - a.progress_score;
    return (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99);
  });
}

export function statusLabel(status: string | null | undefined): string {
  switch (status) {
    case "LOBBY":
      return "Gathering heroes";
    case "IN_PROGRESS":
      return "Battle in progress";
    case "COMPLETED":
      return "Battle complete";
    case "ABANDONED":
      return "Battle abandoned";
    case "CANCELLED":
      return "Arena cancelled";
    default:
      return status ?? "";
  }
}
