/* Local pass-and-play engine (single device, offline demo).

A compact, well-tested implementation of the core G-2 rules for hot-seat play:
six houses, shared team tokens, two-round interleaved scheduling, six/capture/
finish bonus rolls (single extra roll), three consecutive sixes forfeiting the
turn, safe cells, blocking, exact home-lane finishing and ranked placements.
Online matches always use the authoritative backend engine; this module is
never used for networked play.
*/

import type {
  EventView,
  HouseId,
  LegalMove,
  LocalMatchView,
  MatchView,
  MoveRoute,
  MoveStepView,
  PlayerSeat,
  PlacementRecord,
  PublicState,
  TeamPlayer,
  TeamView,
  TokenView,
} from "@/types";
import {
  BOARD_VERSION,
  FINISH_PROGRESS,
  HOME_ENTRY_PROGRESS,
  HOME_LANE_LENGTH,
  HOUSES,
  LANE_PROGRESS_OFFSET,
  TRACK_CELL_COUNT,
  homeLaneCellId,
  isSafePosition,
  isSharedSafeCell,
} from "./board";

export interface LocalPlayerInput {
  name: string;
  /** True when the AI controls this seat. */
  is_bot?: boolean;
}

export interface LocalTeamInput {
  id?: string;
  name?: string;
  house: HouseId;
  players: LocalPlayerInput[];
}

export interface LocalMatchConfig {
  teams: LocalTeamInput[];
  name?: string;
  matchId?: string;
  seed?: number;
  /** Uniform [0,1) generator. Defaults to a seeded PRNG when seed is set. */
  rng?: () => number;
  friendlyFire?: boolean;
}

export interface LocalRollOutcome {
  match: LocalMatchView;
  dice: number;
  events: EventView[];
}

export interface LocalMoveOutcome {
  match: LocalMatchView;
  move: LegalMove;
  captures: number;
  events: EventView[];
}

const FINISH = FINISH_PROGRESS;

/** Default decision deadline in seconds for pass-and-play turns. */
const TURN_TIMEOUT_SECONDS = 60;

let decisionCounter = 0;

/** Unique identifier for a fresh decision window. */
function newDecisionId(): string {
  decisionCounter += 1;
  return `dec_${Date.now()}_${decisionCounter}`;
}

/** Adds seconds to an ISO timestamp string. */
function addSecondsIso(iso: string | null, seconds: number): string | null {
  if (!iso) return null;
  return new Date(Date.parse(iso) + seconds * 1000).toISOString();
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampDie(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(6, Math.max(1, Math.floor(value)));
}

function nowIso(): string {
  return new Date().toISOString();
}

/** Returns true when the current turn decision has passed its deadline. */
function isDecisionExpired(state: PublicState, nowMs: number = Date.now()): boolean {
  const deadline = state.turn_deadline_at;
  if (!deadline) return false;
  const deadlineMs = Date.parse(deadline);
  return Number.isFinite(deadlineMs) && nowMs >= deadlineMs;
}

/** Public helper for UI handlers to check the active local decision deadline. */
export function isLocalDecisionExpired(
  match: LocalMatchView,
  nowMs: number = Date.now(),
): boolean {
  if (!match.state || match.state.status !== "IN_PROGRESS") return false;
  return isDecisionExpired(match.state, nowMs);
}

/** Starts a fresh decision deadline on the Tx state. */
function startDecision(tx: Tx, decisionType: "ROLL_DICE" | "SELECT_TOKEN"): void {
  const now = nowIso();
  tx.update({
    turn_timeout_seconds: TURN_TIMEOUT_SECONDS,
    turn_started_at: now,
    turn_deadline_at: addSecondsIso(now, TURN_TIMEOUT_SECONDS),
    active_decision_id: newDecisionId(),
    decision_type: decisionType,
  });
}

function cloneTeams(teams: TeamView[]): TeamView[] {
  return teams.map((team) => ({
    ...team,
    players: team.players.map((player) => ({ ...player })),
    tokens: team.tokens.map((token) => ({ ...token })),
  }));
}

function tokenScore(token: TokenView): number {
  if (token.state === "BASE") return 0;
  if (token.state === "FINISHED") return FINISH + 2; // 84
  return (token.progress ?? 0) + 1;
}

function refreshTeam(team: TeamView): TeamView {
  const finished = team.tokens.filter((token) => token.state === "FINISHED").length;
  return {
    ...team,
    finished_count: finished,
    completed: finished === 4,
    progress_score: team.tokens.reduce((sum, token) => sum + tokenScore(token), 0),
  };
}

function isActive(team: TeamView): boolean {
  return !team.completed && !team.abandoned;
}

function houseStart(team: TeamView): number {
  return (HOUSES[team.house_index] ?? HOUSES[0]).startCell;
}

/** Every token standing on a main-track cell, in deterministic team/token order. */
function occupantsOnCell(
  teams: TeamView[],
  cell: number,
): Array<{ team: TeamView; token: TokenView }> {
  const found: Array<{ team: TeamView; token: TokenView }> = [];
  for (const team of teams) {
    const start = houseStart(team);
    for (const token of team.tokens) {
      if (token.state !== "MAIN_TRACK" || token.progress === null) continue;
      if ((start + token.progress) % TRACK_CELL_COUNT === cell) {
        found.push({ team, token });
      }
    }
  }
  return found;
}

/** Build the legal move catalogue for the current team and pending die. */
export function computeLocalLegalMoves(
  teams: TeamView[],
  currentTeamId: string | null,
  dice: number | null,
  phase: string,
  friendlyFire = false,
): LegalMove[] {
  if (dice === null || phase !== "AWAITING_MOVE" || !currentTeamId) return [];
  const team = teams.find((candidate) => candidate.id === currentTeamId);
  if (!team || team.abandoned || team.completed) return [];
  const start = houseStart(team);
  const moves: LegalMove[] = [];

  for (const token of team.tokens) {
    if (token.state === "BASE") {
      if (dice !== 1 && dice !== 6) continue;
      // Shared start/star cells never block a base exit or capture occupants.
      moves.push({
        token_index: token.index,
        token_id: token.id,
        team_id: team.id,
        route: "BASE_EXIT",
        from_state: "BASE",
        from_progress: null,
        from_cell: null,
        to_state: "MAIN_TRACK",
        to_progress: 0,
        to_cell: start,
        to_lane_index: null,
        dice_value: dice,
        finishes: false,
        exits_base: true,
        enters_lane: false,
        captures: [],
      });
      continue;
    }

    if (token.state === "FINISHED" || token.progress === null) continue;
    const progress = token.progress;

    if (token.state === "HOME_LANE") {
      // Exact finish only; a roll that would overshoot is not a legal move.
      const target = progress + dice;
      if (target > FINISH) continue;
      const finishes = target === FINISH;
      moves.push({
        token_index: token.index,
        token_id: token.id,
        team_id: team.id,
        route: "HOME_LANE",
        from_state: "HOME_LANE",
        from_progress: progress,
        from_cell: null,
        to_state: finishes ? "FINISHED" : "HOME_LANE",
        to_progress: target,
        to_cell: null,
        to_lane_index: target - LANE_PROGRESS_OFFSET,
        dice_value: dice,
        finishes,
        exits_base: false,
        enters_lane: false,
        captures: [],
      });
      continue;
    }

    // MAIN_TRACK: one continuous route. Before the designated home-entry
    // route position the token stays on the common outer ring; once the die
    // carries it past the entry it continues directly into its private lane
    // (never wrapping for another outer loop and never overshooting the finish).
    const destination = progress + dice;
    if (destination > HOME_ENTRY_PROGRESS) {
      if (destination > FINISH) continue;
      const finishes = destination === FINISH;
      moves.push({
        token_index: token.index,
        token_id: token.id,
        team_id: team.id,
        route: "ENTER_LANE",
        from_state: "MAIN_TRACK",
        from_progress: progress,
        from_cell: (start + progress) % TRACK_CELL_COUNT,
        to_state: finishes ? "FINISHED" : "HOME_LANE",
        to_progress: destination,
        to_cell: null,
        to_lane_index: destination - LANE_PROGRESS_OFFSET,
        dice_value: dice,
        finishes,
        exits_base: false,
        enters_lane: true,
        captures: [],
      });
      continue;
    }

    const landingCell = (start + destination) % TRACK_CELL_COUNT;
    const fromCell = (start + progress) % TRACK_CELL_COUNT;
    const occupants = occupantsOnCell(teams, landingCell);
    const sharedSafe = isSharedSafeCell(landingCell);
    const safe = isSafePosition(landingCell, team.id);
    const opponents = occupants.filter((occupant) => occupant.team.id !== team.id);
    // Shared start/star cells are shareable: no blocking and no captures.
    // Remaining protected cells (home-safe) still block opponents.
    if (!sharedSafe && safe && opponents.length > 0) continue;
    const captures: LegalMove["captures"] = [];
    if (!sharedSafe && !safe) {
      for (const occupant of occupants) {
        if (occupant.token.id === token.id) continue;
        if (occupant.team.id !== team.id) {
          captures.push({
            kind: "OPPONENT",
            team_id: occupant.team.id,
            token_id: occupant.token.id,
            token_index: occupant.token.index,
            cell: landingCell,
            from_progress: occupant.token.progress ?? 0,
          });
        } else if (friendlyFire) {
          captures.push({
            kind: "FRIENDLY_FIRE",
            team_id: occupant.team.id,
            token_id: occupant.token.id,
            token_index: occupant.token.index,
            cell: landingCell,
            from_progress: occupant.token.progress ?? 0,
          });
        }
      }
    }
    moves.push({
      token_index: token.index,
      token_id: token.id,
      team_id: team.id,
      route: "MAIN_TRACK",
      from_state: "MAIN_TRACK",
      from_progress: progress,
      from_cell: fromCell,
      to_state: "MAIN_TRACK",
      to_progress: destination,
      to_cell: landingCell,
      to_lane_index: null,
      dice_value: dice,
      finishes: false,
      exits_base: false,
      enters_lane: false,
      captures,
    });
  }
  return moves;
}

/**
 * Authoritative ordered per-cell transitions for a resolved local move.
 * Mirrors backend `move_steps`: a base exit consumes the roll as one release
 * transition onto the start cell; every other route visits one cell per
 * progress increment, switching to the private lane after progress 74.
 */
export function localMoveSteps(move: LegalMove, houseIndex: number): MoveStepView[] {
  const house = HOUSES[houseIndex] ?? HOUSES[0];
  const startCell = house.startCell;
  if (move.exits_base) {
    const cell = startCell % TRACK_CELL_COUNT;
    return [
      {
        state: "MAIN_TRACK",
        progress: 0,
        cell,
        lane_index: null,
        cell_id: `${house.id}_TRACK_${cell}`,
      },
    ];
  }
  if (move.from_progress === null || move.to_progress === null) return [];
  const steps: MoveStepView[] = [];
  for (let progress = move.from_progress + 1; progress <= move.to_progress; progress += 1) {
    if (progress <= HOME_ENTRY_PROGRESS) {
      const cell = (startCell + progress) % TRACK_CELL_COUNT;
      steps.push({
        state: "MAIN_TRACK",
        progress,
        cell,
        lane_index: null,
        cell_id: `${house.id}_TRACK_${cell}`,
      });
    } else {
      const laneIndex = progress - LANE_PROGRESS_OFFSET;
      steps.push({
        state: progress === FINISH_PROGRESS ? "FINISHED" : "HOME_LANE",
        progress,
        cell: null,
        lane_index: laneIndex,
        cell_id: homeLaneCellId(house.id, laneIndex),
      });
    }
  }
  return steps;
}

/* ------------------------- snapshot construction ------------------------ */

function snapshotFrom(
  template: MatchView,
  state: PublicState,
  events: EventView[],
  previous: Pick<LocalMatchView, "tie_break_order" | "seat_orders">,
): LocalMatchView {
  const players: PlayerSeat[] = state.teams.flatMap((team) =>
    team.players.map((player) => ({
      player_id: player.id,
      display_name: player.display_name,
      team_id: player.team_id,
      seat: player.seat,
      is_bot: Boolean(player.is_bot),
    })),
  );
  const legal_moves = computeLocalLegalMoves(
    state.teams,
    state.current_team_id,
    state.dice_value,
    state.phase,
    state.friendly_fire,
  );
  const completed = state.status === "COMPLETED";
  const view: LocalMatchView = {
    ...template,
    mode: "local",
    status: completed ? "COMPLETED" : "IN_PROGRESS",
    invite_code: null,
    host_player_id: null,
    teams: state.teams,
    players,
    state,
    legal_moves,
    viewer_player_id: state.current_player_id ?? template.viewer_player_id,
    presence: {},
    state_version: state.version,
    last_event_seq: state.last_event_seq,
    termination_reason: state.termination_reason,
    finished_at: completed ? (template.finished_at ?? nowIso()) : null,
    updated_at: nowIso(),
    server_time: nowIso(),
    turn_timeout_seconds: state.turn_timeout_seconds,
    turn_started_at: state.turn_started_at,
    turn_deadline_at: state.turn_deadline_at,
    active_decision_id: state.active_decision_id,
    decision_type: state.decision_type,
    tie_break_order: previous.tie_break_order,
    seat_orders: previous.seat_orders,
    _lastEvents: events,
  };
  return view;
}

export function localEvents(match: LocalMatchView): EventView[] {
  return match._lastEvents ?? [];
}

/* ------------------------------ transaction ----------------------------- */

interface PendingEvent {
  type: string;
  payload: Record<string, unknown>;
}

class Tx {
  state: PublicState;
  teams: TeamView[];
  placements: PlacementRecord[];
  seq: number;
  events: PendingEvent[] = [];
  tieBreakOrder: string[];

  constructor(match: LocalMatchView) {
    const state = match.state;
    if (!state) throw new Error("Local match has no state");
    this.state = { ...state };
    this.teams = cloneTeams(state.teams);
    this.placements = [...state.placements];
    this.seq = state.last_event_seq;
    this.tieBreakOrder = match.tie_break_order;
  }

  emit(type: string, payload: Record<string, unknown>): number {
    this.seq += 1;
    this.events.push({ type, payload });
    return this.seq;
  }

  update(patch: Partial<PublicState>): void {
    this.state = { ...this.state, ...patch };
  }

  team(teamId: string | null): TeamView | undefined {
    return this.teams.find((team) => team.id === teamId);
  }

  tieIndex(): Map<string, number> {
    return new Map(this.tieBreakOrder.map((id, index) => [id, index]));
  }

  /** Record one placement (emits TeamPlaced first, then stores the record). */
  place(team: TeamView, method: PlacementRecord["method"]): PlacementRecord {
    const place = this.placements.length + 1;
    const seq = this.emit("TeamPlaced", {
      place,
      team_id: team.id,
      team_name: team.name,
      house_index: team.house_index,
      method,
      finished_tokens: team.finished_count,
      progress_score: team.progress_score,
    });
    const record: PlacementRecord = {
      place,
      team_id: team.id,
      method,
      finished_tokens: team.finished_count,
      progress_score: team.progress_score,
      at_event_seq: seq,
    };
    this.placements.push(record);
    return record;
  }

  /** A team has brought all four tokens home: claim the next placement. */
  recordCompletion(team: TeamView): void {
    if (!team.completed || this.placements.some((placement) => placement.team_id === team.id)) {
      return;
    }
    const place = this.placements.length + 1;
    this.emit("TeamCompleted", {
      team_id: team.id,
      team_name: team.name,
      house_index: team.house_index,
      place,
      finished_count: team.finished_count,
      round: this.state.round_number,
      opportunity_number: this.state.opportunity_number,
    });
    this.place(team, "FINISHED");
  }

  /**
   * Natural finalization: when at most one still-playing (non-abandoned)
   * unplaced team remains. That team is placed REMAINING; abandoned teams are
   * ranked after it by progress formula then tie-break. Mirrors the backend.
   */
  finalize(reason = "PLACEMENTS_DETERMINED"): boolean {
    if (this.state.status === "COMPLETED") return true;
    const placedIds = new Set(this.placements.map((placement) => placement.team_id));
    const unplaced = this.teams.filter((team) => !placedIds.has(team.id));
    const playing = unplaced.filter((team) => !team.abandoned);
    if (playing.length > 1) return false;

    for (const team of playing) this.place(team, "REMAINING");

    const tieIndex = this.tieIndex();
    const abandoned = unplaced
      .filter((team) => team.abandoned)
      .sort(
        (a, b) =>
          b.progress_score - a.progress_score ||
          b.finished_count - a.finished_count ||
          (tieIndex.get(a.id) ?? 0) - (tieIndex.get(b.id) ?? 0),
      );
    for (const team of abandoned) this.place(team, "ABANDONED");

    const actualReason = playing.length > 0 ? reason : "NO_ACTIVE_TEAMS";
    this.emit("MatchFinished", {
      match_id: this.state.match_id,
      reason: actualReason,
      actor: "system",
      placements: this.placements,
      winner_team_id: this.placements[0]?.team_id ?? null,
    });
    this.update({
      status: "COMPLETED",
      phase: "MATCH_COMPLETE",
      placements: [...this.placements],
      termination_reason: actualReason,
      termination_actor: "system",
      dice_value: null,
      bonus_pending: false,
      consecutive_sixes: 0,
      turn_deadline_at: null,
      active_decision_id: null,
      decision_type: null,
    });
    return true;
  }

  /** Administrative / time-limit termination: rank every remaining team. */
  finalizeByProgress(reason: string, actor: string): void {
    const placedIds = new Set(this.placements.map((placement) => placement.team_id));
    const tieIndex = this.tieIndex();
    const remaining = this.teams
      .filter((team) => !placedIds.has(team.id))
      .sort(
        (a, b) =>
          Number(a.abandoned) - Number(b.abandoned) ||
          b.finished_count - a.finished_count ||
          b.progress_score - a.progress_score ||
          (tieIndex.get(a.id) ?? 0) - (tieIndex.get(b.id) ?? 0),
      );
    for (const team of remaining) {
      this.place(team, team.abandoned ? "ABANDONED" : "PROGRESS");
    }
    this.emit("MatchFinished", {
      match_id: this.state.match_id,
      reason,
      actor,
      placements: this.placements,
      winner_team_id: this.placements[0]?.team_id ?? null,
    });
    this.update({
      status: "COMPLETED",
      phase: "MATCH_COMPLETE",
      placements: [...this.placements],
      termination_reason: reason,
      termination_actor: actor,
      dice_value: null,
      bonus_pending: false,
      consecutive_sixes: 0,
      turn_deadline_at: null,
      active_decision_id: null,
      decision_type: null,
    });
  }

  /** End the current opportunity, finalize, or schedule the next active team. */
  advanceOpportunity(reason: string): void {
    const state = this.state;
    this.emit("OpportunityEnded", {
      reason,
      player_id: state.current_player_id,
      team_id: state.current_team_id,
      round: state.round_number,
      opportunity_number: state.opportunity_number,
      dice_value: state.dice_value,
    });
    const fromTeamId = state.current_team_id;
    const fromRound: 1 | 2 = state.round_number === 2 ? 2 : 1;
    this.update({
      dice_value: null,
      bonus_pending: false,
      consecutive_sixes: 0,
    });
    // Natural finalization always reports PLACEMENTS_DETERMINED (or
    // NO_ACTIVE_TEAMS); the specific opportunity-end reason stays on the
    // OpportunityEnded event, mirroring the authoritative engine.
    if (this.finalize("PLACEMENTS_DETERMINED")) return;

    const active = this.teams.filter(isActive);
    if (active.length === 0) {
      // Defensive: finalize above should always have completed the match.
      this.finalize("NO_ACTIVE_TEAMS");
      return;
    }
    const order = this.teams.map((team) => team.id);
    const fromIndex = fromTeamId ? order.indexOf(fromTeamId) : -1;
    const after = active.filter((team) => order.indexOf(team.id) > fromIndex);
    let nextRound: 1 | 2;
    let nextTeam: TeamView;
    if (fromRound === 1) {
      if (after.length > 0) {
        nextRound = 1;
        nextTeam = after[0];
      } else {
        nextRound = 2;
        nextTeam = active[0];
      }
    } else if (after.length > 0) {
      nextRound = 2;
      nextTeam = after[0];
    } else {
      nextRound = 1;
      nextTeam = active[0];
    }
    const opportunityNumber = state.opportunity_number + 1;
    const playerId = this.seatOrders(nextTeam.id, nextRound);
    const seat = nextTeam.players.find((player) => player.id === playerId)?.seat ?? 0;
    this.update({
      round_number: nextRound,
      opportunity_number: opportunityNumber,
      current_team_id: nextTeam.id,
      current_player_id: playerId,
      phase: "AWAITING_ROLL",
      dice_value: null,
      bonus_pending: false,
      consecutive_sixes: 0,
    });
    startDecision(this, "ROLL_DICE");
    this.emit("PlayerScheduled", {
      player_id: playerId,
      team_id: nextTeam.id,
      round: nextRound,
      seat,
      opportunity_number: opportunityNumber,
    });
    this.emit("TurnStarted", {
      player_id: playerId,
      team_id: nextTeam.id,
      round: nextRound,
      seat,
      opportunity_number: opportunityNumber,
      phase: "AWAITING_ROLL",
    });
  }

  /** Overridden by the engine with the match's persisted seat orders. */
  seatOrders(_teamId: string, _round: 1 | 2): string {
    throw new Error("seatOrders not configured");
  }
}

function commit(match: LocalMatchView, tx: Tx, seatOrders: Record<string, [string, string]>): {
  match: LocalMatchView;
  events: EventView[];
} {
  const previousVersion = match.state?.version ?? 0;
  const version = previousVersion + 1;
  // Resolve events after the state settles; early TeamPlaced events reference
  // the sequence number allocated when emitted, which Tx.seq preserved.
  const events: EventView[] = tx.events.map((event, index) => {
    // seq mapping: events emitted in order ending at tx.seq.
    const seq = tx.seq - tx.events.length + 1 + index;
    return {
      seq,
      type: event.type,
      payload: event.payload,
      state_version: version,
      created_at: nowIso(),
    };
  });
  const nextState: PublicState = {
    ...tx.state,
    version,
    last_event_seq: tx.seq,
    teams: tx.teams,
    placements: tx.placements,
  };
  const view = snapshotFrom(match, nextState, events, {
    tie_break_order: match.tie_break_order,
    seat_orders: seatOrders,
  });
  return { match: view, events };
}

function makeTx(match: LocalMatchView): Tx {
  const tx = new Tx(match);
  tx.seatOrders = (teamId, round) => {
    const order = match.seat_orders[teamId];
    if (!order) {
      const team = match.teams.find((candidate) => candidate.id === teamId);
      return team?.players[0]?.id ?? "";
    }
    return order[round - 1];
  };
  return tx;
}

/* ------------------------------- creation ------------------------------ */

export function createLocalMatch(config: LocalMatchConfig): LocalMatchView {
  if (config.teams.length < 2 || config.teams.length > 6) {
    throw new Error("Local battles need between 2 and 6 teams");
  }
  const rng = config.rng ?? mulberry32(config.seed ?? 20261225);
  const ids = new Set<string>();
  const houses = new Set<string>();
  const teams: TeamView[] = config.teams.map((input, index) => {
    const house = HOUSES.find((candidate) => candidate.id === input.house);
    if (!house) throw new Error(`Unknown house: ${String(input.house)}`);
    if (houses.has(house.id)) throw new Error("Each team must use a distinct house");
    houses.add(house.id);
    const id = input.id ?? `team_${index + 1}`;
    if (ids.has(id)) throw new Error("Duplicate team id");
    ids.add(id);
    if (input.players.length < 1 || input.players.length > 2) {
      throw new Error("Each team needs one or two players");
    }
    const players: TeamPlayer[] = input.players.map((player, seat) => ({
      id: `${id}_p${seat + 1}`,
      display_name: player.name.trim() || `${house.name} ${seat + 1}`,
      team_id: id,
      seat,
      is_bot: Boolean(player.is_bot),
    }));
    const tokens: TokenView[] = Array.from({ length: 4 }, (_, tokenIndex) => ({
      id: `${id}:token:${tokenIndex}`,
      index: tokenIndex,
      team_id: id,
      state: "BASE",
      progress: null,
      cell: null,
    }));
    return {
      id,
      name: input.name?.trim() || house.name,
      house_index: house.index,
      house_id: house.id,
      house_name: house.name,
      colour: house.colour,
      colour_hex: house.colourHex,
      abandoned: false,
      completed: false,
      finished_count: 0,
      progress_score: 0,
      players,
      tokens,
    };
  });

  const seat_orders: Record<string, [string, string]> = {};
  for (const team of teams) {
    const first = team.players[0].id;
    const second = team.players[1]?.id ?? first;
    seat_orders[team.id] =
      team.players.length === 2 && rng() < 0.5 ? [second, first] : [first, second];
  }

  const tie_break_order = teams.map((team) => team.id);
  for (let i = tie_break_order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [tie_break_order[i], tie_break_order[j]] = [tie_break_order[j], tie_break_order[i]];
  }

  const firstTeam = teams[0];
  const firstPlayerId = seat_orders[firstTeam.id][0];
  const now = nowIso();
  const initialDecisionId = newDecisionId();
  const matchId = config.matchId ?? `local_${Math.floor(rng() * 1e9).toString(36)}`;
  const state: PublicState = {
    match_id: matchId,
    status: "IN_PROGRESS",
    phase: "AWAITING_ROLL",
    version: 1,
    last_event_seq: 3,
    friendly_fire: Boolean(config.friendlyFire),
    time_limit_seconds: 0,
    reconnect_window_seconds: 0,
    board_version: BOARD_VERSION,
    round_number: 1,
    opportunity_number: 1,
    current_team_id: firstTeam.id,
    current_player_id: firstPlayerId,
    dice_value: null,
    consecutive_sixes: 0,
    bonus_pending: false,
    placements: [],
    termination_reason: null,
    termination_actor: null,
    teams,
    active_house_indices: teams.map((team) => team.house_index),
    team_order: teams.map((team) => team.id),
    roll_count: 0,
    turn_timeout_seconds: TURN_TIMEOUT_SECONDS,
    turn_started_at: now,
    turn_deadline_at: addSecondsIso(now, TURN_TIMEOUT_SECONDS),
    active_decision_id: initialDecisionId,
    decision_type: "ROLL_DICE",
  };

  const template: MatchView = {
    match_id: matchId,
    name: config.name?.trim() || "Local Pass & Play",
    mode: "local",
    status: "IN_PROGRESS",
    invite_code: null,
    host_player_id: null,
    friendly_fire: Boolean(config.friendlyFire),
    time_limit_seconds: 0,
    reconnect_window_seconds: 0,
    board_version: state.board_version,
    config: { friendly_fire: Boolean(config.friendlyFire), board_version: state.board_version },
    created_at: now,
    started_at: now,
    finished_at: null,
    updated_at: now,
    state_version: 1,
    last_event_seq: 3,
    termination_reason: null,
    teams,
    players: [],
    state,
    legal_moves: [],
    viewer_player_id: firstPlayerId,
    presence: {},
    opportunity_started_at: now,
    server_time: now,
    turn_timeout_seconds: TURN_TIMEOUT_SECONDS,
    turn_started_at: now,
    turn_deadline_at: addSecondsIso(now, TURN_TIMEOUT_SECONDS),
    active_decision_id: initialDecisionId,
    decision_type: "ROLL_DICE",
  };

  const events: EventView[] = [
    {
      seq: 1,
      type: "MatchStarted",
      payload: {
        match_id: matchId,
        board_version: state.board_version,
        friendly_fire: state.friendly_fire,
        time_limit_seconds: 0,
        reconnect_window_seconds: 0,
        team_count: teams.length,
        active_house_indices: state.active_house_indices,
        team_order: state.team_order,
        tie_break_order,
      },
      state_version: 1,
      created_at: now,
    },
    {
      seq: 2,
      type: "PlayerScheduled",
      payload: {
        player_id: firstPlayerId,
        team_id: firstTeam.id,
        round: 1,
        seat: 0,
        opportunity_number: 1,
      },
      state_version: 1,
      created_at: now,
    },
    {
      seq: 3,
      type: "TurnStarted",
      payload: {
        player_id: firstPlayerId,
        team_id: firstTeam.id,
        round: 1,
        seat: 0,
        opportunity_number: 1,
        phase: "AWAITING_ROLL",
      },
      state_version: 1,
      created_at: now,
    },
  ];
  return snapshotFrom(template, state, events, { tie_break_order, seat_orders });
}

/* -------------------------------- actions -------------------------------- */

function requireInProgress(match: LocalMatchView): void {
  if (!match.state || match.state.status !== "IN_PROGRESS") {
    throw new Error("The battle is already over");
  }
}

export function localRoll(
  match: LocalMatchView,
  rng: () => number = Math.random,
): LocalRollOutcome {
  requireInProgress(match);
  const state = match.state as PublicState;

  // Auto-skip if the current decision deadline has already expired.
  if (isDecisionExpired(state)) {
    throw new Error("Turn decision expired; the turn passed to another player");
  }

  if (state.phase !== "AWAITING_ROLL") throw new Error("A move is pending");
  const tx = makeTx(match);
  const wasBonusRoll = Boolean(state.bonus_pending);
  const dice = clampDie(Math.floor(rng() * 6) + 1);
  const streak = dice === 6 ? state.consecutive_sixes + 1 : 0;
  tx.update({
    dice_value: dice,
    roll_count: state.roll_count + 1,
    consecutive_sixes: streak,
    bonus_pending: false,
  });
  tx.emit("DiceRolled", {
    player_id: state.current_player_id,
    team_id: state.current_team_id,
    dice,
    is_bonus_roll: wasBonusRoll,
    round: state.round_number,
    opportunity_number: state.opportunity_number,
    consecutive_sixes: streak,
  });

  if (streak >= 3) {
    // Third consecutive six: the move and its bonus are cancelled, the
    // earlier resolved actions of this opportunity remain, streak resets via
    // the opportunity end and the next team is scheduled.
    tx.emit("TurnForfeited", {
      player_id: state.current_player_id,
      team_id: state.current_team_id,
      reason: "THREE_CONSECUTIVE_SIXES",
      dice,
      round: state.round_number,
      opportunity_number: state.opportunity_number,
    });
    tx.advanceOpportunity("THREE_CONSECUTIVE_SIXES");
  } else {
    const options = computeLocalLegalMoves(
      tx.teams,
      state.current_team_id,
      dice,
      "AWAITING_MOVE",
      state.friendly_fire,
    );
    if (options.length === 0) {
      // No legal move: the opportunity ends automatically (no bonus roll).
      tx.update({ phase: "AWAITING_MOVE" });
      tx.advanceOpportunity("NO_LEGAL_MOVE");
    } else {
      tx.update({ phase: "AWAITING_MOVE", dice_value: dice });
      startDecision(tx, "SELECT_TOKEN");
    }
  }
  const result = commit(match, tx, match.seat_orders);
  return { match: result.match, dice, events: result.events };
}

export function localMove(
  match: LocalMatchView,
  tokenIndex: number,
  route?: MoveRoute,
): LocalMoveOutcome {
  requireInProgress(match);
  const state = match.state as PublicState;

  // Auto-skip if the current decision deadline has already expired.
  if (isDecisionExpired(state)) {
    throw new Error("Turn decision expired; the turn passed to another player");
  }

  if (state.phase !== "AWAITING_MOVE") throw new Error("Roll the dice first");
  const candidates = match.legal_moves.filter(
    (candidate) => candidate.token_index === tokenIndex && (!route || candidate.route === route),
  );
  if (candidates.length === 0) throw new Error("That token cannot make that move");
  const move = candidates[0];
  const tx = makeTx(match);
  const dice = move.dice_value;
  const team = tx.team(move.team_id);
  if (!team) throw new Error("Unknown team");
  const token = team.tokens[tokenIndex];
  const schedule = {
    round: state.round_number,
    opportunity_number: state.opportunity_number,
  };

  tx.emit("PhaseChanged", {
    phase: "RESOLVING_ACTION",
    action: "move_token",
    player_id: state.current_player_id,
    team_id: team.id,
    token_id: token.id,
    route: move.route,
  });

  // --- apply movement + all captures atomically on the cloned state -------
  token.state = move.to_state;
  token.progress = move.to_progress;
  token.cell = move.to_cell;

  // --- movement event --------------------------------------------------------
  const steps = localMoveSteps(move, team.house_index);
  if (move.exits_base) {
    tx.emit("TokenExitedBase", {
      team_id: team.id,
      token_id: token.id,
      token_index: token.index,
      dice,
      from_state: "BASE",
      to_state: move.to_state,
      to_progress: move.to_progress,
      to_cell: move.to_cell,
      steps,
      ...schedule,
    });
  } else if (move.enters_lane) {
    tx.emit("TokenEnteredHomeLane", {
      team_id: team.id,
      token_id: token.id,
      token_index: token.index,
      dice,
      from_state: "MAIN_TRACK",
      from_progress: move.from_progress,
      from_cell: move.from_cell,
      to_state: move.to_state,
      to_progress: move.to_progress,
      lane_index: move.to_lane_index,
      finished: move.finishes,
      steps,
      ...schedule,
    });
  } else {
    tx.emit("TokenMoved", {
      team_id: team.id,
      token_id: token.id,
      token_index: token.index,
      dice,
      route: move.route,
      from_state: move.from_state,
      from_progress: move.from_progress,
      from_cell: move.from_cell,
      to_state: move.to_state,
      to_progress: move.to_progress,
      to_cell: move.to_cell,
      lane_index: move.to_lane_index,
      steps,
      ...schedule,
    });
  }

  // --- captures (ordered by team order, token index; all atomic) -----------
  tx.emit("PhaseChanged", {
    phase: "RESOLVING_CAPTURE",
    player_id: state.current_player_id,
    team_id: team.id,
    token_id: token.id,
    capture_count: move.captures.length,
  });
  const teamOrder = new Map(tx.teams.map((candidate, index) => [candidate.id, index]));
  const orderedCaptures = [...move.captures].sort(
    (a, b) =>
      (teamOrder.get(a.team_id) ?? 0) - (teamOrder.get(b.team_id) ?? 0) ||
      a.token_index - b.token_index,
  );
  let capturedOpponents = 0;
  let capturedTeammates = 0;
  const touchedTeams = new Set<string>([team.id]);
  for (const capture of orderedCaptures) {
    const victimTeam = tx.team(capture.team_id);
    const victim = victimTeam?.tokens.find((candidate) => candidate.id === capture.token_id);
    if (!victimTeam || !victim) continue;
    victim.state = "BASE";
    victim.progress = null;
    victim.cell = null;
    touchedTeams.add(victimTeam.id);
    const friendly = capture.kind === "FRIENDLY_FIRE";
    if (friendly) capturedTeammates += 1;
    else capturedOpponents += 1;
    tx.emit(friendly ? "FriendlyFireCapture" : "TokenCaptured", {
      captured_team_id: victimTeam.id,
      captured_token_id: victim.id,
      captured_token_index: victim.index,
      captured_by_team_id: team.id,
      captured_by_token_id: token.id,
      captured_by_player_id: state.current_player_id,
      cell: capture.cell,
      from_state: "MAIN_TRACK",
      from_progress: capture.from_progress,
      to_state: "BASE",
      kind: capture.kind,
      ...schedule,
    });
  }

  // Refresh every touched team's derived counters on the cloned state.
  for (const touchedId of touchedTeams) {
    const index = tx.teams.findIndex((candidate) => candidate.id === touchedId);
    if (index >= 0) tx.teams[index] = refreshTeam(tx.teams[index]);
  }
  const refreshed = tx.team(team.id) as TeamView;

  // --- finish & placement checks ---------------------------------------------
  tx.emit("PhaseChanged", {
    phase: "CHECKING_FINISH",
    player_id: state.current_player_id,
    team_id: team.id,
    token_id: token.id,
    finished: move.finishes,
  });
  if (move.finishes) {
    tx.emit("TokenFinished", {
      team_id: refreshed.id,
      token_id: token.id,
      token_index: token.index,
      lane_index: HOME_LANE_LENGTH - 1,
      progress: FINISH,
      finished_count: refreshed.finished_count,
      team_completed: refreshed.completed,
      ...schedule,
    });
  }
  tx.emit("PhaseChanged", {
    phase: "CHECKING_PLACEMENTS",
    player_id: state.current_player_id,
    team_id: team.id,
    finished_count: refreshed.finished_count,
    team_completed: refreshed.completed,
  });
  if (refreshed.completed) tx.recordCompletion(refreshed);

  // --- centralised bonus evaluation: single extra roll, Six > Capture > Finish
  tx.emit("PhaseChanged", {
    phase: "EVALUATING_BONUS",
    player_id: state.current_player_id,
    team_id: team.id,
    team_completed: refreshed.completed,
  });
  const sources: string[] = [];
  if (dice === 6) sources.push("SIX");
  if (capturedOpponents > 0) sources.push("OPPONENT_CAPTURE");
  if (capturedTeammates > 0) sources.push("FRIENDLY_FIRE_CAPTURE");
  if (move.finishes) sources.push("FINISH");
  const primary =
    sources.includes("SIX")
      ? "SIX"
      : capturedOpponents > 0 || capturedTeammates > 0
        ? "CAPTURE"
        : move.finishes
          ? "FINISH"
          : null;
  const granted = sources.length > 0 && !refreshed.completed;

  if (granted) {
    tx.update({ phase: "AWAITING_ROLL", dice_value: null, bonus_pending: true });
    startDecision(tx, "ROLL_DICE");
    tx.emit("BonusGranted", {
      player_id: state.current_player_id,
      team_id: refreshed.id,
      dice_value: dice,
      sources,
      primary,
      granted_roll: true,
      ...schedule,
      is_winning_action: false,
    });
  } else {
    tx.advanceOpportunity(refreshed.completed ? "TEAM_COMPLETED" : "ACTION_RESOLVED");
  }

  const result = commit(match, tx, match.seat_orders);
  return { match: result.match, move, captures: capturedOpponents + capturedTeammates, events: result.events };
}

export function localSkip(
  match: LocalMatchView,
  reason: string = "SKIP",
): { match: LocalMatchView; events: EventView[] } {
  requireInProgress(match);
  const state = match.state as PublicState;
  const tx = makeTx(match);
  tx.emit("PlayerSkipped", {
    player_id: state.current_player_id,
    team_id: state.current_team_id,
    reason,
    round: state.round_number,
    opportunity_number: state.opportunity_number,
    dice_value: state.dice_value,
    phase: state.phase,
  });
  tx.advanceOpportunity(reason);
  const result = commit(match, tx, match.seat_orders);
  return { match: result.match, events: result.events };
}

export function localAbandonTeam(
  match: LocalMatchView,
  teamId: string,
  actorPlayerId?: string,
): { match: LocalMatchView; events: EventView[] } {
  requireInProgress(match);
  const state = match.state as PublicState;
  const tx = makeTx(match);
  const index = tx.teams.findIndex((candidate) => candidate.id === teamId);
  if (index < 0) throw new Error("Unknown team");
  const team = tx.teams[index];
  if (team.abandoned || team.completed) throw new Error("That team can no longer abandon");
  if (tx.placements.some((placement) => placement.team_id === teamId)) {
    throw new Error("That team is already placed");
  }
  tx.emit("TeamAbandoned", {
    team_id: teamId,
    actor: actorPlayerId ?? state.current_player_id ?? "system",
    reason: "ABANDONED",
    round: state.round_number,
    opportunity_number: state.opportunity_number,
  });
  tx.teams[index] = { ...team, abandoned: true };
  if (state.current_team_id === teamId) {
    tx.advanceOpportunity("TEAM_ABANDONED");
  } else {
    tx.finalize();
  }
  const result = commit(match, tx, match.seat_orders);
  return { match: result.match, events: result.events };
}

/** Administrative / time-limit termination with ranked placements. */
export function localTerminate(
  match: LocalMatchView,
  reason: "ADMIN" | "TIME_LIMIT" = "ADMIN",
  actor = "admin",
): { match: LocalMatchView; events: EventView[] } {
  requireInProgress(match);
  const tx = makeTx(match);
  tx.finalizeByProgress(reason, actor);
  const result = commit(match, tx, match.seat_orders);
  return { match: result.match, events: result.events };
}

/** Convenience for the hot-seat status bar. */
export function localCurrentPlayerName(match: LocalMatchView): string {
  const playerId = match.state?.current_player_id;
  return match.players.find((player) => player.player_id === playerId)?.display_name ?? "—";
}

export function localCurrentTeam(match: LocalMatchView): TeamView | undefined {
  const teamId = match.state?.current_team_id;
  return match.teams.find((team) => team.id === teamId);
}
