/* Shared battle screen: SVG arena, dice + turn controls, standings, live
 * event feed, reconnect/presence indicators and final placements.
 *
 * Both the offline pass-and-play mode and the networked mode render this
 * component. It never decides rules: every button calls back to its parent
 * (which talks to the local engine or the authoritative backend). */

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Board from "@/features/game/board/Board";
import TurnTimer from "@/features/game/components/TurnTimer";
import Dice3D from "@/animations/dice/components/Dice3D";
import { useAuthoritativeDiceAnimation } from "@/animations/dice/hooks/useAuthoritativeDiceAnimation";
import { useAuthoritativeCoinMovement, type HouseFlashEvent } from "@/animations/coins";
import {
  isWebGLAvailable,
  prefersReducedMotion,
} from "@/animations/shared/animationUtils";
import { useGameSfx } from "@/animations/gameAudio";
import { HOUSES } from "@/game/board";
import {
  CinematicOverlayHost,
  useCinematicDirector,
} from "@/animations/coins/cinematics";
import type {
  EventView,
  HouseId,
  LegalMove,
  MatchView,
  PlacementRecord,
  PublicState,
  TeamView,
} from "@/types";
import type { ConnectionStatus } from "@/services/realtime";
import {
  createEventContext,
  describeEvent,
  formatClock,
  formatMinutes,
  formatSeconds,
  liveStandings,
  placementTeamName,
  reasonLabel,
  statusLabel,
} from "@/game/format";
import { resolveBoardOrientation } from "@/features/game/board/boardOrientation";

export interface GameScreenProps {
  match: MatchView;
  events: EventView[];
  viewerPlayerId: string | null;
  /** Whether the viewer may send actions at all (true for hot-seat). */
  canAct: boolean;
  /** Hot-seat mode shows a pass-the-device hint and never blocks on seats. */
  localMode?: boolean;
  /**
   * Explicit local viewer house anchor (0..5) for offline play. Only used when
   * `localMode` is true; online orientation always resolves from identity.
   */
  localHouseIndex?: number | null;
  connection?: ConnectionStatus;
  submitting?: boolean;
  error?: string | null;
  notice?: string | null;
  onDismissError?: () => void;
  onRoll: () => void;
  onMove: (move: LegalMove) => void;
  onSkip: () => void;
  onAbandon?: () => void;
  onTerminate?: () => void;
  onLeave: () => void;
  onResync?: () => void;
  onRematch?: () => void;
  leaveLabel?: string;
  /** Optional header controls (e.g. online voice chat) rendered in the header. */
  headerExtra?: ReactNode;
  /** Top-area board orientation control (local pass-and-play Board view select). */
  boardViewControl?: ReactNode;
}

/** Five-point star used by the safe-cell legend glyph, mirroring the board. */
const LEGEND_STAR_POINTS = Array.from({ length: 10 }, (_, index) => {
  const radius = index % 2 === 0 ? 8.2 : 3.6;
  const angle = (-90 + index * 36) * (Math.PI / 180);
  return `${Math.cos(angle) * radius},${Math.sin(angle) * radius}`;
}).join(" ");

const MAX_LOG_ITEMS = 40;

/**
 * Time the 3D capture/homecoming presentation (movement, return/burst, pulse
 * and token flash) gets on the board before a full-screen capture/victory
 * cinematic starts and covers it. Covers the 1500 ms homecoming burst and the
 * 1400 ms token highlight; active coin movement also holds the cinematic.
 */
const CAPTURE_CINEMATIC_HOLD_MS = 1600;

/** Extra settle time after the on-board die finishes fading out before the
 * centre roll button reappears, so players can read the rolled number first. */
const ROLL_BUTTON_REVEAL_DELAY_MS = 350;

/** Value of the most recent roll that ended the turn with no legal move.
 * Returns null when the latest opportunity ended for any other reason or a
 * newer roll has already been recorded. */
function latestNoLegalMoveRoll(events: EventView[]): number | null {
  let ended: EventView | null = null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index].type === "OpportunityEnded") {
      ended = events[index];
      break;
    }
  }
  if (!ended || ended.payload.reason !== "NO_LEGAL_MOVE") return null;
  let rollValue: unknown = ended.payload.dice_value;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.type !== "DiceRolled") continue;
    if (event.seq > ended.seq) return null;
    rollValue = event.payload.dice;
    break;
  }
  return typeof rollValue === "number" &&
    Number.isInteger(rollValue) &&
    rollValue >= 1 &&
    rollValue <= 6
    ? rollValue
    : null;
}

function useServerNow(serverTime: string | undefined, active: boolean): number {
  const offset = useMemo(() => {
    const parsed = serverTime ? Date.parse(serverTime) : NaN;
    return Number.isFinite(parsed) ? parsed - Date.now() : 0;
  }, [serverTime]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const handle = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(handle);
  }, [active]);
  return Date.now() + offset;
}

const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  idle: "Idle",
  connecting: "Connecting…",
  open: "Live",
  reconnecting: "Reconnecting…",
  closed: "Disconnected",
};

function placementMethodLabel(method: string): string {
  switch (method) {
    case "FINISHED":
      return "All four tokens home";
    case "PROGRESS":
      return "Ranked by progress";
    case "ABANDONED":
      return "Abandoned";
    default:
      return reasonLabel(method) || method;
  }
}

function teamHasPlayer(team: TeamView, playerId: string | null): boolean {
  if (!playerId) return false;
  return team.players.some((player) => player.id === playerId);
}

export default function GameScreen({
  match,
  events,
  viewerPlayerId,
  canAct,
  localMode = false,
  localHouseIndex = null,
  connection,
  submitting = false,
  error,
  notice,
  onDismissError,
  onRoll,
  onMove,
  onSkip,
  onAbandon,
  onTerminate,
  onLeave,
  onResync,
  onRematch,
  leaveLabel = "Leave arena",
  headerExtra,
  boardViewControl,
}: GameScreenProps) {
  const state = match.state as PublicState | null;
  const inProgress = state?.status === "IN_PROGRESS";
  const completed = state?.status === "COMPLETED" || match.status === "COMPLETED";
  const abandoned = state?.status === "ABANDONED" || match.status === "ABANDONED";
  const now = useServerNow(match.server_time, inProgress === true);

  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [rollRevealHold, setRollRevealHold] = useState(false);
  const rollClickPendingRef = useRef(false);
  const [housesOpen, setHousesOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [matchMenuOpen, setMatchMenuOpen] = useState(false);
  const toolbarRef = useRef<HTMLElement | null>(null);
  const anyDropdownOpen = housesOpen || logOpen || matchMenuOpen;
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const [flashTokenIds, setFlashTokenIds] = useState<string[]>([]);
  const [houseFlashes, setHouseFlashes] = useState<Partial<Record<HouseId, HouseFlashEvent>>>({});
  const [capturePresentationActive, setCapturePresentationActive] = useState(false);
  const prevTeamsRef = useRef<Map<string, string>>(new Map());
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supports3D = useMemo(() => isWebGLAvailable(), []);
  const autoMoveAttemptedRef = useRef<string | null>(null);

  // The backend (or local engine) owns every dice result. This controller
  // reacts only to NEW authoritative roll transitions and animates towards
  // that exact value; initial mount, reconnects and resyncs show the settled
  // value immediately.
  const dice = useAuthoritativeDiceAnimation({
    state,
    events,
    matchId: match.match_id ?? null,
    completed,
    connection,
    error,
  });

  // Authoritative character miniature movement. Only a new movement event
  // carrying engine `steps` animates the 3D piece; reconnects/resyncs settle
  // immediately and stale/duplicate events are ignored by the controller.
  const coinMovement = useAuthoritativeCoinMovement({
    state,
    events,
    matchId: match.match_id ?? null,
    completed,
    connection,
  });
  const coinsAnimating = coinMovement.isAnimating;

  // Keep the centre roll button completely hidden from the click until the
  // entire dice overlay (tumble + result hold + fade) has finished, then wait
  // a short beat before showing it again. Without this, an instant turn pass
  // (no legal move) keeps state in AWAITING_ROLL and the button would sit on
  // top of the rolling die, flicker translucent and hide the rolled number.
  const diceBusy =
    dice.isAnimating ||
    dice.phase === "RESULT_DISPLAYED" ||
    dice.phase === "FADING_OUT";
  useEffect(() => {
    if (diceBusy || (submitting && rollClickPendingRef.current)) {
      if (diceBusy) rollClickPendingRef.current = false;
      setRollRevealHold(true);
      return undefined;
    }
    if (!rollRevealHold) return undefined;
    const timer = window.setTimeout(() => {
      rollClickPendingRef.current = false;
      setRollRevealHold(false);
    }, ROLL_BUTTON_REVEAL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [diceBusy, submitting, rollRevealHold]);

  // Dice roll and per-step coin movement sounds. Presentation-only: each new
  // authoritative animation sequence plays its plan once, respects mute and
  // never changes game state or animation timings.
  const gameSfx = useGameSfx({ dice, coinMovement });

  // Capture / friendly-fire / victory cinematics: driven purely by new
  // authoritative event sequences, baselined on mount and resynced cleanly.
  // While the new 3D capture/homecoming presentation is playing (or a token
  // is still moving), hold the full-screen cinematic so it cannot cover the
  // new effect; it starts right after instead.
  const cinematics = useCinematicDirector({
    state,
    events,
    matchId: match.match_id ?? null,
    completed,
    connection,
    hold: capturePresentationActive || coinsAnimating,
  });

  const stateVersion = state?.version ?? 0;
  useEffect(() => {
    setSelectedTokenId(null);
    setConfirmAbandon(false);
    setConfirmTerminate(false);
  }, [stateVersion]);

  useEffect(
    () => () => {
      if (flashTimerRef.current !== null) clearTimeout(flashTimerRef.current);
      if (captureHoldTimerRef.current !== null) {
        clearTimeout(captureHoldTimerRef.current);
      }
    },
    [],
  );

  // Top-bar dropdowns close on outside click / Escape and act as one popover
  // group (opening one closes the others).
  useEffect(() => {
    if (!anyDropdownOpen) return undefined;
    const closeAll = () => {
      setHousesOpen(false);
      setLogOpen(false);
      setMatchMenuOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (toolbarRef.current && target instanceof Node && toolbarRef.current.contains(target)) {
        return;
      }
      closeAll();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAll();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [anyDropdownOpen]);

  // Detect tokens that returned to BASE (captures) and finish moves for a
  // short purely visual flash. Authoritative state is never modified. Run in
  // a layout effect so the cinematic hold is set before the browser paints.
  useLayoutEffect(() => {
    if (!state) return;
    const previous = prevTeamsRef.current;
    const flashed: string[] = [];
    const houseEvents: Partial<Record<HouseId, HouseFlashEvent>> = {};
    for (const team of state.teams) {
      const houseId = HOUSES.find((house) => house.index === team.house_index)?.id;
      for (const token of team.tokens) {
        const was = previous.get(token.id);
        if (was && was !== token.state && (token.state === "BASE" || token.state === "FINISHED")) {
          flashed.push(token.id);
          if (houseId) {
            houseEvents[houseId] = {
              id: `${token.id}-${token.state}-${Date.now()}`,
              houseId,
              kind: token.state === "BASE" ? "capture" : "finish",
            };
          }
        }
        previous.set(token.id, token.state);
      }
    }
    if (flashed.length === 0) return;

    setFlashTokenIds(flashed);
    setHouseFlashes((current) => ({ ...current, ...houseEvents }));
    if (flashTimerRef.current !== null) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      flashTimerRef.current = null;
      setFlashTokenIds([]);
    }, 1400);

    // Give the 3D return/burst/homecoming presentation its moment before the
    // full-screen cinematic starts. Without WebGL or with reduced motion there
    // is no 3D presentation, so cinematics keep starting immediately.
    if (supports3D && !prefersReducedMotion()) {
      setCapturePresentationActive(true);
      if (captureHoldTimerRef.current !== null) {
        clearTimeout(captureHoldTimerRef.current);
      }
      captureHoldTimerRef.current = setTimeout(() => {
        captureHoldTimerRef.current = null;
        setCapturePresentationActive(false);
      }, CAPTURE_CINEMATIC_HOLD_MS);
    }
  }, [state, supports3D]);

  const lastMovedTokenId = useMemo(() => {
    // Highlight the token that just moved into the lane / finished.
    if (!state) return null;
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];
      if (event.type === "TokenFinished" || event.type === "TokenEnteredHomeLane") {
        const id = event.payload.token_id;
        if (typeof id === "string") return id;
      }
      if (event.type === "DiceRolled" || event.type === "OpportunityEnded") break;
    }
    return null;
  }, [events, state]);

  // Auto-move when there is exactly one legal move. Multiple options (for
  // example a 6 or 1 that can either leave base or move a token already on
  // the track) always stay a player choice. The attempt is keyed by state
  // version so a failed action can be retried manually without looping.
  const autoState = state;
  const autoEliminatedIds =
    autoState?.eliminated_player_ids ?? match.eliminated_player_ids ?? [];
  const autoViewerTeam =
    autoState?.teams.find((team) => teamHasPlayer(team, viewerPlayerId)) ?? null;
  const autoViewerEliminated =
    !localMode &&
    viewerPlayerId !== null &&
    (Boolean(match.is_spectator) ||
      autoEliminatedIds.includes(viewerPlayerId) ||
      Boolean(
        autoViewerTeam?.players.some(
          (player) => player.id === viewerPlayerId && player.eliminated,
        ),
      ) ||
      Boolean(autoViewerTeam?.is_eliminated));
  const autoMyTurn =
    canAct &&
    !autoViewerEliminated &&
    !abandoned &&
    inProgress &&
    autoState !== null &&
    autoState.current_player_id !== null &&
    autoState.current_player_id === viewerPlayerId;
  const autoMoves =
    autoMyTurn &&
    autoState?.phase === "AWAITING_MOVE" &&
    !dice.isAnimating &&
    !coinMovement.isAnimating &&
    !submitting
      ? match.legal_moves ?? []
      : [];
  const autoSingleMove = autoMoves.length === 1 ? autoMoves[0] : null;
  const autoMoveKey =
    autoSingleMove && autoState
      ? `${match.match_id ?? ""}:${autoState.version}:${autoSingleMove.token_id}:${autoSingleMove.route}`
      : null;
  useEffect(() => {
    if (!autoSingleMove || !autoMoveKey) return;
    if (autoMoveAttemptedRef.current === autoMoveKey) return;
    // Defer one macrotask so a fresh roll's animation has time to synchronously
    // enter its active phase before we act; if the die starts rolling, the
    // cleanup cancels this timer and the effect re-runs once it settles.
    const timer = setTimeout(() => {
      if (autoMoveAttemptedRef.current === autoMoveKey) return;
      autoMoveAttemptedRef.current = autoMoveKey;
      onMove(autoSingleMove);
    }, 0);
    return () => clearTimeout(timer);
  }, [autoMoveKey, autoSingleMove, onMove]);

  if (!state) {
    return (
      <div className="game-screen" data-testid="game-screen">
        <div className="panel empty-panel">
          <h2>Preparing the arena…</h2>
          <p>The battle state has not been dealt yet.</p>
          <button type="button" className="btn btn--ghost" onClick={onLeave}>
            {leaveLabel}
          </button>
        </div>
      </div>
    );
  }

  const teams = state.teams;
  const orientation = resolveBoardOrientation({
    teams,
    players: match.players,
    viewerPlayerId,
    localMode,
    localHouseIndex: localMode ? localHouseIndex : null,
  });
  const rotationDegrees = orientation.rotationDegrees;
  const viewerTeam = teams.find((team) => teamHasPlayer(team, viewerPlayerId)) ?? null;
  const eliminatedIds = state.eliminated_player_ids ?? match.eliminated_player_ids ?? [];
  const viewerEliminated =
    !localMode &&
    viewerPlayerId !== null &&
    (Boolean(match.is_spectator) ||
      eliminatedIds.includes(viewerPlayerId) ||
      Boolean(viewerTeam?.players.some((player) => player.id === viewerPlayerId && player.eliminated)) ||
      Boolean(viewerTeam?.is_eliminated));
  // Eliminated players stay connected as spectators and cannot act.
  const effectiveCanAct = canAct && !viewerEliminated && !abandoned;
  const currentTeam = teams.find((team) => team.id === state.current_team_id) ?? null;
  const currentPlayer =
    match.players.find((player) => player.player_id === state.current_player_id) ??
    currentTeam?.players.find((player) => player.id === state.current_player_id) ??
    null;
  const currentPlayerName =
    currentPlayer?.display_name ??
    currentTeam?.players.find((player) => player.id === state.current_player_id)?.display_name ??
    "—";
  const currentIsBot = Boolean(
    currentPlayer?.is_bot ||
      currentTeam?.players.some(
        (player) => player.id === state.current_player_id && player.is_bot,
      ),
  );
  const myTurn =
    effectiveCanAct &&
    inProgress &&
    state.current_player_id !== null &&
    state.current_player_id === viewerPlayerId;
  const diceAnimating = dice.isAnimating;
  // The six-streak notice is part of the roll result, so hold it back until
  // the die has finished rolling, just like the rolled value itself.
  const showSixStreak = state.consecutive_sixes > 0 && !diceAnimating;
  const passedRoll =
    state.phase === "AWAITING_ROLL" ? latestNoLegalMoveRoll(events) : null;
  const rollButtonVisible = !diceBusy && !rollRevealHold;
  const diceDisplayValue = dice.displayValue;
  const diceBoardValue =
    diceDisplayValue ??
    ((dice.phase === "RESULT_DISPLAYED" || dice.phase === "FADING_OUT") &&
    dice.sequence
      ? dice.sequence.value
      : null);
  // Keep server-provided moves off the board and turn card until the die has
  // finished revealing the roll that made those moves legal.
  const usableMoves: LegalMove[] = myTurn && !diceAnimating ? match.legal_moves : [];
  const selectedMoves = selectedTokenId
    ? usableMoves.filter((move) => move.token_id === selectedTokenId)
    : [];

  const eventContext = createEventContext({ players: match.players, teams });
  const logItems = events
    .map((event) => ({ event, text: describeEvent(event, eventContext) }))
    .filter((item): item is { event: EventView; text: string } => Boolean(item.text))
    .slice(-MAX_LOG_ITEMS)
    .reverse();

  const startedMs = match.started_at ? Date.parse(match.started_at) : NaN;
  const finishedMs = match.finished_at ? Date.parse(match.finished_at) : NaN;
  const referenceNow = Number.isFinite(finishedMs) ? finishedMs : now;
  const elapsedSeconds = Number.isFinite(startedMs) ? Math.max(0, (referenceNow - startedMs) / 1000) : 0;
  const timeLimit = state.time_limit_seconds;
  const remainingSeconds = timeLimit > 0 ? Math.max(0, timeLimit - elapsedSeconds) : null;
  const timeDanger = remainingSeconds !== null && remainingSeconds <= 300 && inProgress;
  const elapsedPct =
    timeLimit > 0 ? Math.min(100, Math.max(0, (elapsedSeconds / timeLimit) * 100)) : 0;

  const maxEndMs = match.max_match_end_at ? Date.parse(match.max_match_end_at) : NaN;
  const maxEndSecondsLeft = Number.isFinite(maxEndMs)
    ? Math.max(0, Math.ceil((maxEndMs - now) / 1000))
    : null;
  const noProgressMs = match.no_progress_deadline_at
    ? Date.parse(match.no_progress_deadline_at)
    : NaN;
  const noProgressSecondsLeft = Number.isFinite(noProgressMs)
    ? Math.max(0, Math.ceil((noProgressMs - now) / 1000))
    : null;

  const offlinePlayers = Object.entries(match.presence ?? {})
    .filter(([playerId, entry]) => !entry.online && playerId !== viewerPlayerId)
    .map(([playerId, entry]) => {
      const player = match.players.find((candidate) => candidate.player_id === playerId);
      const deadlineMs = entry.reconnect_deadline ? Date.parse(entry.reconnect_deadline) : NaN;
      const secondsLeft = Number.isFinite(deadlineMs)
        ? Math.max(0, Math.ceil((deadlineMs - now) / 1000))
        : null;
      const eliminationDeadline = match.elimination_deadlines?.[playerId];
      const eliminationMs = eliminationDeadline ? Date.parse(eliminationDeadline) : NaN;
      const eliminationSecondsLeft = Number.isFinite(eliminationMs)
        ? Math.max(0, Math.ceil((eliminationMs - now) / 1000))
        : null;
      return {
        playerId,
        name: player?.display_name ?? playerId,
        secondsLeft,
        eliminationSecondsLeft,
        deadline: entry.reconnect_deadline,
      };
    });

  const standings = liveStandings({ teams, state });
  const placements: PlacementRecord[] = [...state.placements].sort((a, b) => a.place - b.place);
  const winner = placements[0];
  const isHost = !localMode && match.host_player_id !== null && match.host_player_id === viewerPlayerId;
  const canAbandon =
    inProgress &&
    !localMode &&
    Boolean(onAbandon) &&
    viewerTeam !== null &&
    !viewerTeam.completed &&
    !viewerTeam.abandoned &&
    !viewerEliminated;
  const canTerminate = inProgress && Boolean(onTerminate) && isHost;

  const handleTokenClick = (teamId: string, tokenIndex: number) => {
    if (!myTurn || diceAnimating || coinsAnimating) return;
    const tokenId = `${teamId}:token:${tokenIndex}`;
    const moves = usableMoves.filter((move) => move.token_id === tokenId);
    if (moves.length === 0) return;
    if (moves.length === 1) {
      setSelectedTokenId(null);
      onMove(moves[0]);
      return;
    }
    setSelectedTokenId((current) => (current === tokenId ? null : tokenId));
  };

  const canRoll =
    myTurn &&
    state.phase === "AWAITING_ROLL" &&
    !submitting &&
    !diceAnimating &&
    !coinsAnimating;
  const movesLocked = submitting || diceAnimating || coinsAnimating;

  return (
    <div className="game-screen" data-testid="game-screen">
      <header className="game-header">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onLeave}>
          ← {leaveLabel}
        </button>
        <div className="game-header__title">
          <h2>{match.name}</h2>
          <div className="chip-row">
            <span className="chip">{statusLabel(match.status)}</span>
            <span className="chip chip--muted">{match.mode === "local" ? "Pass & Play" : match.mode === "public" ? "Quick Match" : "Private Room"}</span>
            {state.friendly_fire && <span className="chip chip--danger">Friendly Fire</span>}
            <span className="chip chip--muted">
              Round {state.round_number} · Turn {state.opportunity_number}
            </span>
          </div>
        </div>
        <div className="game-header__aside">
          {headerExtra}
          {connection && (
            <span
              className={`connection-pill connection-pill--${connection}`}
              data-testid="connection-status"
              data-status={connection}
            >
              <i aria-hidden="true" />
              {CONNECTION_LABEL[connection]}
            </span>
          )}
          <button
            type="button"
            className="btn btn--ghost btn--sm game-sound-toggle"
            onClick={gameSfx.toggleMuted}
            aria-pressed={gameSfx.muted}
            aria-label={gameSfx.muted ? "Turn game sounds on" : "Mute game sounds"}
            title={gameSfx.muted ? "Turn game sounds on" : "Mute game sounds"}
            data-testid="game-sound-toggle"
          >
            {gameSfx.muted ? "Sound off" : "Sound on"}
          </button>
          <div className={`match-clock ${timeDanger ? "match-clock--danger" : ""}`} data-testid="match-clock">
            <span className="match-clock__label">Battle clock</span>
            <span className="match-clock__value">{formatClock(elapsedSeconds)}</span>
            {timeLimit > 0 && (
              <span className="match-clock__limit">
                {timeDanger ? `${formatSeconds(remainingSeconds! * 1000)} left` : `limit ${formatMinutes(timeLimit)}`}
              </span>
            )}
            {timeLimit > 0 && (
              <div className="meter" aria-hidden="true">
                <span style={{ width: `${elapsedPct}%` }} />
              </div>
            )}
            {inProgress && maxEndSecondsLeft !== null && (
              <span className="match-clock__limit" data-testid="max-lifetime-countdown">
                Match ends in {formatSeconds(maxEndSecondsLeft * 1000)}
              </span>
            )}
            {inProgress && noProgressSecondsLeft !== null && noProgressSecondsLeft <= 120 && (
              <span className="match-clock__limit" data-testid="no-progress-countdown">
                No-progress end in {formatSeconds(noProgressSecondsLeft * 1000)}
              </span>
            )}
          </div>
        </div>
      </header>

      {connection && (connection === "reconnecting" || connection === "closed") && inProgress && (
        <div className="banner banner--warning" role="status" data-testid="reconnect-banner">
          <span>
            {connection === "closed"
              ? "The live channel is closed. You can still refresh state or try a resync."
              : "Connection interrupted — reconnecting and replaying missed events…"}
          </span>
          {onResync && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onResync}>
              Resync now
            </button>
          )}
        </div>
      )}

      {viewerEliminated && inProgress && (
        <div className="banner banner--warning" role="status" data-testid="spectator-banner">
          <span>
            You were eliminated and are now spectating. The battle continues with the remaining
            players.
          </span>
        </div>
      )}

      {offlinePlayers.length > 0 && inProgress && (
        <div className="banner banner--danger" role="alert" data-testid="offline-banner">
          {offlinePlayers.map((entry) => (
            <span key={entry.playerId}>
              {entry.name} lost connection
              {entry.secondsLeft !== null
                ? ` — auto-skip in ${formatSeconds(entry.secondsLeft * 1000)}`
                : ""}
              .{" "}
              {entry.eliminationSecondsLeft !== null && (
                <em>
                  Elimination in {formatSeconds(entry.eliminationSecondsLeft * 1000)} unless they
                  return.
                </em>
              )}
            </span>
          ))}
        </div>
      )}

      {notice && (
        <div className="banner banner--info" role="status" data-testid="game-notice">
          {notice}
        </div>
      )}

      {error && (
        <div className="banner banner--error" role="alert" data-testid="game-error">
          <span>{error}</span>
          {onDismissError && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onDismissError}>
              Dismiss
            </button>
          )}
        </div>
      )}

      <div className="game-layout">
        <section
          className="arena-toolbar panel"
          ref={toolbarRef}
          aria-label="Battle controls"
        >
          {abandoned && (
            <section className="panel result-card arena-result-card result-card--abandoned" data-testid="abandoned-card" aria-label="Battle abandoned">
              <p className="eyebrow">Battle abandoned</p>
              <h3 className="result-card__winner">No contest — no winner</h3>
              <p className="muted small">
                {reasonLabel(state.termination_reason ?? match.termination_reason ?? "ABANDONED")}
              </p>
              <p className="muted small">
                This battle ended without a winner or placements. No ranked stats were recorded.
              </p>
              <div className="button-row">
                <button type="button" className="btn btn--ghost" onClick={onLeave}>
                  {leaveLabel}
                </button>
              </div>
            </section>
          )}

          {completed && winner && (
            <section className="panel result-card arena-result-card" data-testid="result-card" aria-label="Final standings">
              <p className="eyebrow">Battle complete</p>
              <h3 className="result-card__winner">
                <span
                  className="colour-swatch"
                  style={{ background: teams.find((team) => team.id === winner.team_id)?.colour_hex ?? "#e8c67a" }}
                />
                Victory — {placementTeamName(match, winner)}
              </h3>
              <ol className="placement-list">
                {placements.map((placement) => {
                  const team = teams.find((candidate) => candidate.id === placement.team_id);
                  return (
                    <li key={placement.team_id} data-testid="placement-row">
                      <span className={`place-medal place-medal--${placement.place}`}>#{placement.place}</span>
                      <span className="placement-list__main">
                        <strong style={{ color: team?.colour_hex }}>{placementTeamName(match, placement)}</strong>
                        <small>{placementMethodLabel(placement.method)}</small>
                      </span>
                      <span className="placement-list__stats">
                        {placement.finished_tokens}/4 · {placement.progress_score} pts
                      </span>
                    </li>
                  );
                })}
              </ol>
              {state.termination_reason && (
                <p className="muted small">
                  Ended: {reasonLabel(state.termination_reason)}
                  {state.termination_actor ? ` · by ${state.termination_actor}` : ""}
                </p>
              )}
              <div className="button-row">
                {onRematch && (
                  <button type="button" className="btn btn--primary" onClick={onRematch}>
                    Rematch
                  </button>
                )}
                <button type="button" className="btn btn--ghost" onClick={onLeave}>
                  {leaveLabel}
                </button>
              </div>
            </section>
          )}

          <section
            className="panel turn-card"
            aria-label="Turn controls"
            style={{
              ["--turn-accent" as string]:
                inProgress && currentTeam ? currentTeam.colour_hex : "#e8c67a",
            }}
          >
            {inProgress && currentTeam && (
              <>
                <div className="turn-card__who">
                  <span
                    className="team-emblem"
                    style={{ background: currentTeam.colour_hex }}
                    aria-hidden="true"
                  >
                    {currentTeam.house_name.slice(0, 1)}
                  </span>
                  <div>
                    <p className="eyebrow">
                      {currentPlayerName}&apos;s turn
                      {currentIsBot && (
                        <span className="badge badge--ai" data-testid="current-player-ai">
                          AI
                        </span>
                      )}
                    </p>
                    <h3 style={{ color: currentTeam.colour_hex }}>
                      {currentTeam.name}
                      {currentTeam.house_name && currentTeam.house_name !== currentTeam.name && (
                        <small> · {currentTeam.house_name}</small>
                      )}
                    </h3>
                  </div>
                </div>

                <div className="turn-card__dice">
                  <div className="turn-card__dice-info">
                    {state.phase === "AWAITING_ROLL" &&
                      (diceAnimating ? (
                        <p role="status">Rolling the dice…</p>
                      ) : (
                        <>
                          <p>
                            {state.bonus_pending
                              ? "Bonus roll earned — same player rolls again."
                              : showSixStreak
                                ? `Six streak ${state.consecutive_sixes}/3 — a third six forfeits the turn.`
                                : localMode
                                ? currentIsBot
                                  ? `${currentPlayerName} is rolling the dice…`
                                  : `${currentPlayerName}, take the device and roll.`
                                : "Roll the dice to begin the turn."}
                          </p>
                          {passedRoll !== null && (
                            <p className="turn-card__last-roll" data-testid="last-roll-result">
                              Rolled{" "}
                              <strong
                                data-testid="dice-result"
                                data-value={passedRoll}
                                aria-label={`Dice result: ${passedRoll}`}
                              >
                                {passedRoll}
                              </strong>
                              . No legal move — turn passed.
                            </p>
                          )}
                        </>
                      ))}
                    {state.phase === "AWAITING_MOVE" && (
                      diceAnimating ? (
                        <p role="status">Rolling the dice…</p>
                      ) : <p>
                        Rolled{" "}
                        <strong
                          data-testid="dice-result"
                          data-value={state.dice_value ?? ""}
                          aria-label={`Dice result: ${state.dice_value}`}
                        >{state.dice_value}</strong>.{" "}
                        {currentIsBot
                          ? `${currentPlayerName} (AI) is choosing a move…`
                          : myTurn
                            ? usableMoves.length === 1
                              ? "Only one legal move — moving automatically."
                              : usableMoves.length > 1
                                ? "Choose a highlighted token or target on the board."
                                : "No legal move available — the turn will pass."
                            : `Waiting for ${currentPlayerName} to move.`}
                      </p>
                    )}
                    {state.phase !== "AWAITING_ROLL" && state.phase !== "AWAITING_MOVE" && (
                      <p>Resolving the action…</p>
                    )}
                    {state.bonus_pending && <span className="pill pill--gold">Bonus roll ready</span>}
                    {showSixStreak && (
                      <span className="pill pill--warning">Six streak {state.consecutive_sixes}/3</span>
                    )}
                  </div>
                </div>

                {myTurn &&
                  state.phase === "AWAITING_MOVE" &&
                  !diceAnimating &&
                  usableMoves.length > 0 && (
                    <p className="muted small board-move-hint" data-testid="board-move-hint">
                      Tap any glowing coin on the board — including your home lane — to move it.
                    </p>
                  )}

                {selectedMoves.length > 1 && (
                  <p className="muted small">Selected token highlighted on the board.</p>
                )}

                {!localMode && !myTurn && (
                  <p className="muted small waiting-hint" data-testid="turn-waiting-hint">
                    {viewerEliminated
                      ? "You are eliminated — spectating the battle."
                      : state.current_player_id === viewerPlayerId
                        ? "Please wait…"
                        : currentIsBot
                          ? `${currentPlayerName} (AI, ${currentTeam.name}) is taking its turn…`
                          : `Waiting for ${currentPlayerName} (${currentTeam.name}) to act.`}
                  </p>
                )}
                {localMode && currentIsBot && inProgress && (
                  <p className="muted small waiting-hint" data-testid="ai-turn-hint">
                    {currentPlayerName} (AI) is taking its turn automatically…
                  </p>
                )}
              </>
            )}

            {completed && (
              <p className="muted small">
                The arena is sealed. Start a new battle or return to the hub.
              </p>
            )}
            {abandoned && (
              <p className="muted small">
                This battle ended without a contest. Return to the hub to start another.
              </p>
            )}

          </section>

          <div className="arena-toolbar__actions">
            {boardViewControl}
            {(canRoll || (myTurn && state.phase === "AWAITING_MOVE" && !diceAnimating)) && (
              <button
                type="button"
                className="btn btn--ghost btn--sm arena-skip-button"
                onClick={onSkip}
                disabled={movesLocked}
                data-testid="skip-button"
              >
                Skip this turn
              </button>
            )}

            <div className="arena-dropdown">
              <button
                type="button"
                className={`btn btn--ghost btn--sm arena-dropdown__toggle ${
                  housesOpen ? "arena-dropdown__toggle--open" : ""
                }`}
                aria-haspopup="true"
                aria-expanded={housesOpen}
                aria-controls="arena-houses-panel"
                onClick={() => {
                  setHousesOpen((open) => !open);
                  setLogOpen(false);
                  setMatchMenuOpen(false);
                }}
                data-testid="houses-toggle"
              >
                Houses
                <span className="arena-dropdown__caret" aria-hidden="true">▾</span>
              </button>
              {housesOpen && (
                <div
                  id="arena-houses-panel"
                  className="arena-dropdown__panel arena-dropdown__panel--houses"
                  role="region"
                  aria-label="Houses"
                >
          <section className="standings-card" aria-label="Houses">
            <p className="eyebrow">Houses</p>
            <ul className="standings-list" data-testid="standings-list">
              {standings.map((team) => {
                const placed = state.placements.find((placement) => placement.team_id === team.id);
                const isTurnTeam = inProgress && team.id === state.current_team_id;
                const isViewerTeam = teamHasPlayer(team, viewerPlayerId);
                const isOffline = team.players.some(
                  (player) => match.presence?.[player.id]?.online === false,
                );
                const teamEliminated = Boolean(team.is_eliminated) || team.abandoned;
                return (
                  <li
                    key={team.id}
                    className={`standing ${isTurnTeam ? "standing--active" : ""} ${teamEliminated ? "standing--abandoned" : ""}`}
                    data-testid="standing-row"
                    data-team-id={team.id}
                  >
                    <span className="standing__bar" style={{ background: team.colour_hex }} />
                    <div className="standing__main">
                      <strong>
                        {team.name}
                        {isViewerTeam && isTurnTeam && <span className="badge badge--gold">turn</span>}
                        {placed && <span className="badge">#{placed.place}</span>}
                        {team.completed && <span className="badge badge--gold">home</span>}
                        {team.abandoned && <span className="badge badge--danger">abandoned</span>}
                        {!team.abandoned && team.is_eliminated && inProgress && (
                          <span className="badge badge--danger">eliminated</span>
                        )}
                      </strong>
                      <small>
                        {team.players.length === 0
                          ? "No players"
                          : team.players.some((player) => player.eliminated)
                            ? team.players.map((player, index) => (
                                <span
                                  key={player.id}
                                  className={
                                    player.eliminated ? "standing__player--eliminated" : undefined
                                  }
                                >
                                  {index > 0 ? " · " : ""}
                                  {player.display_name}
                                  {player.is_bot && (
                                    <span className="badge badge--ai">AI</span>
                                  )}
                                  {player.eliminated ? " (out)" : ""}
                                </span>
                              ))
                            : team.players.map((player, index) => (
                                <span key={player.id}>
                                  {index > 0 ? " · " : ""}
                                  {player.display_name}
                                  {player.is_bot && (
                                    <span className="badge badge--ai">AI</span>
                                  )}
                                </span>
                              ))}
                        {isOffline && <span className="offline-dot"> · offline</span>}
                      </small>
                    </div>
                    <div className="standing__stats" aria-label={`${team.finished_count} of 4 tokens finished`}>
                      <span>{team.finished_count}/4</span>
                      <small>{team.progress_score} pts</small>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
                </div>
              )}
            </div>

            <div className="arena-dropdown">
              <button
                type="button"
                className={`btn btn--ghost btn--sm arena-dropdown__toggle ${
                  logOpen ? "arena-dropdown__toggle--open" : ""
                }`}
                aria-haspopup="true"
                aria-expanded={logOpen}
                aria-controls="arena-log-panel"
                onClick={() => {
                  setLogOpen((open) => !open);
                  setHousesOpen(false);
                  setMatchMenuOpen(false);
                }}
                data-testid="log-toggle"
              >
                Battle log
                {logItems.length > 0 && (
                  <span className="arena-dropdown__count" aria-hidden="true">
                    {logItems.length}
                  </span>
                )}
                <span className="arena-dropdown__caret" aria-hidden="true">▾</span>
              </button>
              {logOpen && (
                <div
                  id="arena-log-panel"
                  className="arena-dropdown__panel arena-dropdown__panel--log"
                  role="region"
                  aria-label="Battle log"
                >
                  <section className="event-card" aria-label="Battle log">
                    <p className="eyebrow">Battle log</p>
                    {logItems.length === 0 ? (
                      <p className="muted small">The arena awaits the first roll.</p>
                    ) : (
                      <ol className="event-log" data-testid="event-log">
                        {logItems.map(({ event, text }) => (
                          <li key={`${event.seq}-${event.type}`} className={`event-item event-item--${event.type}`}>
                            <span className="event-seq">{event.seq}</span>
                            <span>{text}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </div>
              )}
            </div>

            {inProgress && (canAbandon || canTerminate) && (
              <div className="arena-dropdown">
                <button
                  type="button"
                  className={`btn btn--ghost btn--sm arena-dropdown__toggle ${
                    matchMenuOpen ? "arena-dropdown__toggle--open" : ""
                  }`}
                  aria-haspopup="true"
                  aria-expanded={matchMenuOpen}
                  aria-controls="arena-match-panel"
                  aria-label="Match options"
                  onClick={() => {
                    setMatchMenuOpen((open) => !open);
                    setHousesOpen(false);
                    setLogOpen(false);
                  }}
                  data-testid="match-menu-toggle"
                >
                  Match
                  <span className="arena-dropdown__caret" aria-hidden="true">▾</span>
                </button>
                {matchMenuOpen && (
                  <div
                    id="arena-match-panel"
                    className="arena-dropdown__panel arena-dropdown__panel--match"
                    role="region"
                    aria-label="Match controls"
                  >
            <section className="danger-card" aria-label="Match controls">
              {canAbandon && (
                <div className="danger-row">
                  {confirmAbandon ? (
                    <>
                      <span>Abandon with {viewerTeam?.name}? You will be ranked last.</span>
                      <div className="button-row">
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={() => {
                            setConfirmAbandon(false);
                            onAbandon?.();
                          }}
                          disabled={submitting}
                        >
                          Confirm abandon
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setConfirmAbandon(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setConfirmAbandon(true)}
                    >
                      Abandon my team
                    </button>
                  )}
                </div>
              )}
              {canTerminate && (
                <div className="danger-row">
                  {confirmTerminate ? (
                    <>
                      <span>End the battle for every player right now?</span>
                      <div className="button-row">
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={() => {
                            setConfirmTerminate(false);
                            onTerminate?.();
                          }}
                          disabled={submitting}
                        >
                          Confirm end battle
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setConfirmTerminate(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setConfirmTerminate(true)}
                    >
                      End battle (host)
                    </button>
                  )}
                </div>
              )}
            </section>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        <section
          className="board-stage"
          aria-label="Game board"
          data-rotation-degrees={String(rotationDegrees)}
          data-viewer-house={
            orientation.viewerHouseIndex === null
              ? undefined
              : String(orientation.viewerHouseIndex)
          }
        >
          <div className="board-surface">
            {/* Inside the square so the chip sits in the board's empty corner and
                shares its left edge, instead of floating beside the board. */}
            {state?.status === "IN_PROGRESS" && (
              <div className="board-turn-timer">
                <TurnTimer match={match} onExpired={localMode ? onSkip : undefined} />
              </div>
            )}
            <Board
              teams={teams}
              activeHouseIndices={state.active_house_indices}
              currentTeamId={state.current_team_id}
              legalMoves={usableMoves}
              selectedTokenId={selectedTokenId}
              onTokenClick={
                myTurn && !diceAnimating && !coinsAnimating
                  ? handleTokenClick
                  : undefined
              }
              onMove={myTurn ? onMove : undefined}
              movesLocked={movesLocked}
              highlightedTokenIds={flashTokenIds}
              lastMovedTokenId={lastMovedTokenId}
              coinMovement={{
                sequence: coinMovement.sequence,
                phase: coinMovement.phase,
              }}
              rotationDegrees={rotationDegrees}
              viewerHouseIndex={orientation.viewerHouseIndex}
              houseFlashes={houseFlashes}
            />
            {inProgress && state.phase === "AWAITING_ROLL" && (
              <button
                type="button"
                className={`board-roll-button ${
                  rollButtonVisible ? "" : "board-roll-button--hidden"
                }`}
                style={{
                  ["--roll-accent" as string]: currentTeam?.colour_hex ?? "#e8c67a",
                }}
                onClick={() => {
                  if (!canRoll) return;
                  rollClickPendingRef.current = true;
                  setRollRevealHold(true);
                  onRoll();
                }}
                disabled={!canRoll}
                data-testid="roll-button"
                aria-label={state.bonus_pending ? "Roll bonus die" : "Roll dice"}
                aria-hidden={rollButtonVisible ? undefined : true}
                tabIndex={rollButtonVisible ? undefined : -1}
              >
                <svg
                  className="board-roll-button__icon"
                  viewBox="0 0 100 100"
                  aria-hidden="true"
                >
                  <rect
                    x="6"
                    y="6"
                    width="88"
                    height="88"
                    rx="22"
                    fill="#fff8e7"
                    stroke="#c9973a"
                    strokeWidth="5"
                  />
                  <circle cx="30" cy="30" r="8" fill="#3b2a12" />
                  <circle cx="70" cy="30" r="8" fill="#3b2a12" />
                  <circle cx="50" cy="50" r="8" fill="#3b2a12" />
                  <circle cx="30" cy="70" r="8" fill="#3b2a12" />
                  <circle cx="70" cy="70" r="8" fill="#3b2a12" />
                </svg>
                <span className="visually-hidden">
                  {state.bonus_pending ? "Roll bonus die" : "Roll dice"}
                </span>
              </button>
            )}
            <div className="board-dice-layer">
              <Dice3D
                value={diceDisplayValue}
                phase={dice.phase}
                sequence={dice.sequence}
                rolling={submitting || diceAnimating}
                label={diceBoardValue ? `Die showing ${diceBoardValue}` : "Die awaiting roll"}
                rotationDegrees={rotationDegrees}
              />
            </div>
            <CinematicOverlayHost
              current={cinematics.current}
              reducedMotion={cinematics.reducedMotion}
              muted={cinematics.muted}
              onToggleMuted={cinematics.toggleMuted}
              onSkip={cinematics.skip}
              rotationDegrees={rotationDegrees}
            />
          </div>
          <div className="board-legend" aria-hidden="true">
            <span className="board-legend__item">
              <svg className="legend-glyph" viewBox="-10 -10 20 20">
                <rect className="legend-glyph__cell" x="-9" y="-9" width="18" height="18" rx="2" />
                <polygon className="legend-glyph__star" points={LEGEND_STAR_POINTS} />
              </svg>
              Safe cell
            </span>
            <span className="board-legend__item">
              <svg className="legend-glyph" viewBox="-10 -10 20 20">
                <rect className="legend-glyph__cell legend-glyph__cell--gateway" x="-9" y="-9" width="18" height="18" rx="2" />
                <path className="legend-glyph__triangle" d="M 0 6.8 L -5.4 -4.2 L 5.4 -4.2 Z" />
              </svg>
              Gateway
            </span>
            <span className="board-legend__item">
              <svg className="legend-glyph legend-glyph--lane" viewBox="-11 -8 22 16">
                <rect className="legend-glyph__lane legend-glyph__lane--red" x="-10" y="-7" width="6" height="14" rx="1" />
                <rect className="legend-glyph__lane legend-glyph__lane--yellow" x="-3" y="-7" width="6" height="14" rx="1" />
                <rect className="legend-glyph__lane legend-glyph__lane--blue" x="4" y="-7" width="6" height="14" rx="1" />
              </svg>
              Private lane
            </span>
            <span className="board-legend__item">
              <svg className="legend-glyph" viewBox="-10 -10 20 20">
                <defs>
                  <linearGradient id="legend-citadel-fill" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#f30e1f" />
                    <stop offset="34%" stopColor="#fed506" />
                    <stop offset="68%" stopColor="#04ae3f" />
                    <stop offset="100%" stopColor="#0070fe" />
                  </linearGradient>
                </defs>
                <polygon
                  className="legend-glyph__wedge"
                  points="0,-8.2 8.4,7.4 -8.4,7.4"
                  fill="url(#legend-citadel-fill)"
                />
              </svg>
              Citadel
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
