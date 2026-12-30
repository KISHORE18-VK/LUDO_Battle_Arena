/* Shared domain types for the Ludo Battle Arena frontend.

These mirror the backend contracts for authentication, private rooms, public
matchmaking, the authoritative match view and the realtime WebSocket
envelopes. Gameplay never derives dice, legal moves, captures, scheduling or
placements on the client when playing online: those arrive from the server.
*/

export type HouseId =
  | "VALKYRIE"
  | "DRAKONIS"
  | "NORTHWOLF"
  | "ELDERGROVE"
  | "ARCANUM"
  | "IRONCLAD";

export type TeamCount = 2 | 3 | 4 | 5 | 6;

export interface HouseInfo {
  index: number;
  id: HouseId;
  name: string;
  colour: string;
  colourHex: string;
  startCell: number;
  gatewayCell: number;
}

export type TokenState = "BASE" | "MAIN_TRACK" | "HOME_LANE" | "FINISHED";

/**
 * One authoritative per-cell transition supplied by the engine on movement
 * events.  The visual layer animates exactly this ordered list; it never
 * derives cells or lane indexes from the dice value itself.
 */
export interface MoveStepView {
  state: Exclude<TokenState, "BASE"> | string;
  progress: number;
  cell: number | null;
  lane_index: number | null;
  /** Stable route cell id, e.g. VALKYRIE_HOME_EXTRA_1. */
  cell_id?: string | null;
}

export interface TokenView {
  id: string;
  index: number;
  team_id: string;
  state: TokenState;
  progress: number | null;
  cell: number | null;
}

export interface SeatView {
  seat: number;
  player_id: string | null;
  display_name: string | null;
  filled: boolean;
  /** True when this seat is controlled by the server/local AI. */
  is_bot?: boolean;
}

export interface TeamPlayer {
  id: string;
  display_name: string;
  team_id: string;
  seat: number;
  /** True when this player is controlled by the AI. */
  is_bot?: boolean;
  /** Phase 4 per-player elimination/abandonment state (additive). */
  eliminated?: boolean;
  elimination_reason?: string | null;
}

export interface TeamView {
  id: string;
  name: string;
  house_index: number;
  house_id: HouseId | string;
  house_name: string;
  colour: string;
  colour_hex: string;
  abandoned: boolean;
  completed: boolean;
  finished_count: number;
  progress_score: number;
  players: TeamPlayer[];
  seats?: SeatView[];
  tokens: TokenView[];
  /** Phase 4 additive team activity metadata. */
  active_players?: string[];
  is_eliminated?: boolean;
}

export interface PlayerSeat {
  player_id: string;
  display_name: string;
  team_id: string;
  seat: number;
  /** True when this player is controlled by the AI. */
  is_bot?: boolean;
}

export type MoveRoute = "BASE_EXIT" | "MAIN_TRACK" | "ENTER_LANE" | "HOME_LANE";

export interface CapturePrediction {
  kind: "OPPONENT" | "FRIENDLY_FIRE" | string;
  team_id: string;
  token_id: string;
  token_index: number;
  cell: number;
  from_progress: number;
}

export interface LegalMove {
  token_index: number;
  token_id: string;
  team_id: string;
  route: MoveRoute;
  from_state: TokenState;
  from_progress: number | null;
  from_cell: number | null;
  to_state: TokenState;
  to_progress: number | null;
  to_cell: number | null;
  to_lane_index: number | null;
  dice_value: number;
  finishes: boolean;
  exits_base: boolean;
  enters_lane: boolean;
  captures: CapturePrediction[];
}

export interface PlacementRecord {
  place: number;
  team_id: string;
  method: "FINISHED" | "PROGRESS" | "ABANDONED" | string;
  finished_tokens: number;
  progress_score: number;
  at_event_seq: number;
}

export type TurnPhase =
  | "AWAITING_ROLL"
  | "AWAITING_MOVE"
  | "RESOLVING_ACTION"
  | "RESOLVING_CAPTURE"
  | "CHECKING_FINISH"
  | "CHECKING_PLACEMENTS"
  | "EVALUATING_BONUS"
  | string;

export interface PublicState {
  match_id: string;
  status: "IN_PROGRESS" | "COMPLETED" | "ABANDONED" | string;
  phase: TurnPhase;
  version: number;
  last_event_seq: number;
  friendly_fire: boolean;
  time_limit_seconds: number;
  reconnect_window_seconds: number;
  board_version: string;
  round_number: number;
  opportunity_number: number;
  current_team_id: string | null;
  current_player_id: string | null;
  dice_value: number | null;
  consecutive_sixes: number;
  bonus_pending: boolean;
  placements: PlacementRecord[];
  termination_reason: string | null;
  termination_actor: string | null;
  teams: TeamView[];
  active_house_indices: number[];
  team_order: string[];
  roll_count: number;
  turn_timeout_seconds: number;
  turn_started_at: string | null;
  turn_deadline_at: string | null;
  active_decision_id: string | null;
  decision_type: string | null;
  /** Phase 4: eliminated/abandoned players remain as spectators. */
  eliminated_player_ids?: string[];
}

export interface PresenceEntry {
  online: boolean;
  offline_since: string | null;
  reconnect_deadline: string | null;
}

export type MatchStatus = "LOBBY" | "IN_PROGRESS" | "COMPLETED" | "ABANDONED" | "CANCELLED";
export type CancellationReason = string | null;

export interface MatchView {
  match_id: string;
  name: string;
  mode: "private" | "public" | string;
  status: MatchStatus | string;
  ranked?: boolean;
  invite_code: string | null;
  host_player_id: string | null;
  friendly_fire: boolean;
  time_limit_seconds: number;
  assignment_mode?: "MANUAL" | "RANDOM" | string;
  reconnect_window_seconds: number;
  board_version: string;
  config: {
    friendly_fire?: boolean;
    time_limit_seconds?: number;
    assignment_mode?: "MANUAL" | "RANDOM" | string;
    reconnect_window_seconds?: number;
    board_version?: string;
    ranked?: boolean;
  };
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string | null;
  state_version: number;
  last_event_seq: number;
  termination_reason: string | null;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: CancellationReason;
  teams: TeamView[];
  players: PlayerSeat[];
  state: PublicState | null;
  legal_moves: LegalMove[];
  viewer_player_id: string;
  presence: Record<string, PresenceEntry>;
  elimination_deadlines?: Record<string, string>;
  eliminated_player_ids?: string[];
  is_spectator?: boolean;
  waiting_expires_at?: string | null;
  max_match_end_at?: string | null;
  no_progress_deadline_at?: string | null;
  all_offline_abandon_at?: string | null;
  stats_finalized_at?: string | null;
  opportunity_started_at: string | null;
  server_time: string;
  turn_timeout_seconds: number;
  turn_started_at: string | null;
  turn_deadline_at: string | null;
  active_decision_id: string | null;
  decision_type: string | null;
}

export interface EventView {
  seq: number;
  type: string;
  payload: Record<string, unknown>;
  state_version?: number;
  created_at?: string;
  match_id?: string;
}

/** Snapshot shape produced by the offline pass-and-play engine. */
export interface LocalMatchView extends MatchView {
  tie_break_order: string[];
  seat_orders: Record<string, [string, string]>;
  _lastEvents?: EventView[];
}

export interface BonusBreakdown {
  dice_value: number | null;
  captured_opponents: number;
  captured_teammates: number;
  finished_token: boolean;
  team_completed: boolean;
  sources: string[];
  primary: string | null;
  granted: boolean;
}

export interface ActionResponse {
  match: MatchView;
  action: string;
  events: EventView[];
  dice_value: number | null;
  legal_moves: LegalMove[];
  move: (Omit<LegalMove, "dice_value" | "captures"> & { dice_value?: number; captures?: unknown[] }) | null;
  captures: unknown[];
  bonus: BonusBreakdown | null;
  replayed: boolean;
}

export interface SyncPayload {
  match: MatchView;
  events: EventView[];
  state_version: number;
  last_event_seq: number;
  reconnect_window_seconds?: number;
  server_time?: string;
  reason?: string;
  cause?: string;
}

export interface PresencePayload {
  match_id?: string;
  player_id: string;
  online: boolean;
  offline_since: string | null;
  reconnect_deadline: string | null;
  reconnect_window_seconds: number;
}

/* ------------------------------- voice chat ------------------------------ */

export type VoiceSignalKind = "offer" | "answer" | "ice" | "hello" | "bye" | "mute";

export interface VoiceIceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

/** Client → server WebRTC signalling payload relayed by the match socket. */
export interface VoiceSignalRequest {
  signal: VoiceSignalKind;
  to?: string;
  sdp?: string;
  candidate?: VoiceIceCandidate;
  muted?: boolean;
}

/** Server → client relayed signalling envelope (never touches game state). */
export interface VoiceSignalPayload {
  match_id?: string;
  from?: string;
  signal: VoiceSignalKind;
  to?: string | null;
  sdp?: string;
  candidate?: VoiceIceCandidate | null;
  muted?: boolean;
}

export interface ArenaCancelledPayload {
  match_id: string;
  cancelled_by: string | null;
  cancelled_at: string | null;
  reason: string | null;
  cancellation_reason?: string | null;
  state_version: number;
  last_event_seq: number;
  match?: MatchView;
  server_time?: string;
}

export interface ErrorPayload {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export type ServerMessageType =
  | "sync"
  | "state_sync"
  | "arena_cancelled"
  | "voice_signal"
  | "ack"
  | "error"
  | "presence"
  | "pong";

export interface ServerEnvelope<T = unknown> {
  type: ServerMessageType | string;
  payload: T;
  clientMsgId?: string;
  timestamp?: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

/* ----------------------------- auth + lobby ----------------------------- */

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  session_id?: string | null;
}

export interface PlayerProfile {
  id: string;
  username: string;
  display_name: string | null;
  email: string;
  avatar_url: string | null;
  account_status: string;
  created_at?: string | null;
  last_active_at?: string | null;
  match_stats?: Record<string, unknown>;
  win_stats?: Record<string, unknown>;
  ranking?: number | null;
}

export interface SessionInfo {
  session_id: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  active: boolean;
  current: boolean;
}

export interface Session {
  token: string;
  refreshToken: string;
  playerId: string;
  username: string;
  displayName: string;
  /** Optional cached profile avatar URL (additive; absent in legacy storage). */
  avatarUrl?: string | null;
}

export interface PublicPlayerProfile {
  player_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  account_status: string;
  created_at?: string | null;
  match_stats?: Record<string, unknown>;
  win_stats?: Record<string, unknown>;
  ranking?: number | null;
}

export interface PublicPlayerStats {
  player_id: string;
  match_stats: Record<string, unknown>;
  win_stats: Record<string, unknown>;
  ranking: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  player_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  games_played: number;
  wins: number;
  losses: number;
  win_percentage: number;
}

export interface AvatarUploadResponse {
  player_id: string;
  avatar_url: string | null;
  content_type?: string;
  size?: number;
}

export interface TeamSpecInput {
  name?: string;
  house?: HouseId | string;
  players: Array<{ player_id?: string; display_name?: string; is_bot?: boolean }>;
}

export interface CreateMatchInput {
  name?: string;
  friendly_fire: boolean;
  time_limit_seconds: number;
  assignment_mode?: "MANUAL" | "RANDOM";
  host_display_name?: string;
  teams: TeamSpecInput[];
}

export interface InvitePreview {
  match_id: string;
  name: string;
  mode: string;
  status: string;
  friendly_fire: boolean;
  time_limit_seconds: number;
  assignment_mode?: "MANUAL" | "RANDOM" | string;
  teams: Array<Pick<TeamView, "id" | "house_id" | "house_name" | "house_index" | "colour" | "colour_hex" | "seats">>;
  open_seats: number;
  total_seats: number;
}

export interface QueueCriteria {
  team_count: number;
  friendly_fire: boolean;
  time_limit_seconds: number;
}

export interface QueueStatus {
  status: "idle" | "waiting" | "matched" | "cancelled" | string;
  player_id?: string;
  position?: number;
  queue_size?: number;
  criteria?: QueueCriteria;
  match_id?: string;
  match?: MatchView;
}

export interface ClientActionPayload {
  action: "roll" | "move" | "skip" | "abandon" | "terminate";
  expected_version?: number;
  token_index?: number;
  route?: MoveRoute;
  team_id?: string;
  reason?: "ADMIN";
}
