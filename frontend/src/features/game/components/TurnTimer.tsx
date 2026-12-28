/* TurnTimer — countdown for the active turn decision.
 *
 * The backend is the authoritative source of online time: this component
 * renders a smooth local countdown from the server-provided absolute deadline
 * and never sends gameplay actions on its own. Online expiration is applied
 * by the backend sweeper and pushed to clients as a state sync.
 *
 * In local pass-and-play the same deadline is maintained by the offline
 * engine, and `onExpired` lets the parent advance the turn when it elapses.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MatchView } from "@/types";

interface TurnTimerProps {
  match: MatchView;
  className?: string;
  /** Fired once when the local countdown reaches zero (pass-and-play auto-skip). */
  onExpired?: () => void;
}

/** How often the local countdown checks the wall clock. */
const TICK_MS = 250;

/** Warning thresholds in seconds. */
const ORANGE_THRESHOLD = 15;
const RED_THRESHOLD = 5;

function remainingSeconds(deadlineAt: string | null, nowMs: number): number {
  if (!deadlineAt) return 0;
  const deadline = Date.parse(deadlineAt);
  if (!Number.isFinite(deadline) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, Math.ceil((deadline - nowMs) / 1000));
}

function formatRemaining(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function appearance(seconds: number): "green" | "orange" | "red" | "expired" {
  if (seconds <= 0) return "expired";
  if (seconds <= RED_THRESHOLD) return "red";
  if (seconds <= ORANGE_THRESHOLD) return "orange";
  return "green";
}

export default function TurnTimer({ match, className, onExpired }: TurnTimerProps) {
  const state = match.state;
  const deadlineAt = state?.turn_deadline_at ?? match.turn_deadline_at ?? null;
  const decisionType = state?.decision_type ?? match.decision_type ?? null;
  const activePlayerId = state?.current_player_id ?? null;
  const isMyTurn = state
    ? activePlayerId !== null && activePlayerId === (match.viewer_player_id ?? null)
    : false;
  const inProgress = state?.status === "IN_PROGRESS";
  const visible = Boolean(deadlineAt && inProgress);

  // Capture the server/client clock skew once per snapshot, then advance with
  // the live wall clock. Using a static snapshot timestamp as "now" would
  // freeze the countdown forever.
  const serverOffset = useMemo(() => {
    const parsed = match.server_time ? Date.parse(match.server_time) : NaN;
    return Number.isFinite(parsed) ? parsed - Date.now() : 0;
  }, [match.server_time]);

  const decisionKey = [
    state?.match_id ?? match.match_id ?? "",
    state?.active_decision_id ?? match.active_decision_id ?? "",
    deadlineAt ?? "",
    activePlayerId ?? "",
    String(state?.opportunity_number ?? ""),
    String(state?.version ?? ""),
  ].join("|");

  const computeRemaining = () => remainingSeconds(deadlineAt, Date.now() + serverOffset);

  const [tick, setTick] = useState<{ key: string; remaining: number }>(() => ({
    key: decisionKey,
    remaining: visible ? computeRemaining() : 0,
  }));
  const firedDecisionRef = useRef<string | null>(null);

  // If the decision changed this render, derive immediately from the new
  // deadline instead of showing the previous turn's remaining value.
  const remaining = visible
    ? tick.key === decisionKey
      ? tick.remaining
      : computeRemaining()
    : 0;

  useEffect(() => {
    if (!visible) {
      setTick((previous) =>
        previous.key === decisionKey && previous.remaining === 0
          ? previous
          : { key: decisionKey, remaining: 0 },
      );
      return undefined;
    }
    const update = () => {
      const next = computeRemaining();
      setTick((previous) =>
        previous.key === decisionKey && previous.remaining === next
          ? previous
          : { key: decisionKey, remaining: next },
      );
    };
    update();
    const handle = setInterval(update, TICK_MS);
    return () => clearInterval(handle);
    // computeRemaining is derived from deadlineAt and serverOffset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, deadlineAt, serverOffset, decisionKey]);

  const isExpired = visible && remaining <= 0;

  // Fire onExpired once per decision when the local countdown reaches zero.
  // Local pass-and-play uses this to auto-skip; online passes no callback and
  // lets the authoritative backend sweeper advance the turn.
  useEffect(() => {
    if (!isExpired || typeof onExpired !== "function") return;
    if (firedDecisionRef.current === decisionKey) return;
    // Guard against a stale render from the previous decision firing for a
    // freshly started turn with a live deadline.
    if (remainingSeconds(deadlineAt, Date.now() + serverOffset) > 0) return;
    firedDecisionRef.current = decisionKey;
    onExpired();
  }, [isExpired, decisionKey, deadlineAt, serverOffset, onExpired]);

  // Every hook above runs unconditionally; only now decide whether to render.
  if (!visible) return null;

  const appearanceState = appearance(remaining);
  const isWarning = appearanceState === "orange" || appearanceState === "red";
  const isCritical = appearanceState === "red";

  let actionLabel: ReactNode;
  if (isExpired) {
    actionLabel = "Turn expired";
  } else if (decisionType === "ROLL_DICE") {
    actionLabel = "Roll the dice";
  } else if (decisionType === "SELECT_TOKEN") {
    actionLabel = "Select a coin";
  } else {
    actionLabel = "Take your turn";
  }

  let whoLabel: ReactNode;
  if (isMyTurn) {
    whoLabel = "Your turn";
  } else if (activePlayerId) {
    whoLabel = `Waiting for ${activePlayerId}...`;
  } else {
    whoLabel = "Waiting for turn…";
  }

  return (
    <div
      className={[
        "turn-timer",
        className,
        isExpired ? "turn-timer--expired" : "",
        isWarning ? "turn-timer--warning" : "",
        isCritical ? "turn-timer--critical" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid="turn-timer"
      data-remaining={String(remaining)}
      data-state={appearanceState}
    >
      <div className="turn-timer__who">{whoLabel}</div>
      <div className="turn-timer__display">
        <span className="turn-timer__value">{formatRemaining(remaining)}</span>
        <span className="turn-timer__label">
          {isExpired ? "expired" : decisionType === "ROLL_DICE" ? "to roll" : "to move"}
        </span>
      </div>
      <div className="turn-timer__bar">
        <div
          className={`turn-timer__fill turn-timer__fill--${appearanceState}`}
          style={{
            width: `${Math.max(0, Math.min(100, remaining / 60) * 100)}%`,
          }}
        />
      </div>
      <div className="turn-timer__action">{actionLabel}</div>
    </div>
  );
}
