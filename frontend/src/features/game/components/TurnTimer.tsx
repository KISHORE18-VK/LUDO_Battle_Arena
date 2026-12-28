/* TurnTimer — display-only countdown for the active turn decision.
 *
 * The backend is the authoritative source of time. This component only reads
 * the server-provided absolute deadline and renders a local countdown. It
 * never decides whether a turn has expired; the backend does that and pushes
 * the updated state over WebSockets.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MatchView } from "@/types";

interface TurnTimerProps {
  match: MatchView;
  className?: string;
}

/** Milliseconds between local countdown ticks. */
const TICK_MS = 1000;

/** Warning thresholds in seconds. */
const ORANGE_THRESHOLD = 15;
const RED_THRESHOLD = 5;

function remainingSeconds(deadlineAt: string | null, serverTime: string | null): number {
  if (!deadlineAt) return 0;
  const deadline = Date.parse(deadlineAt);
  const now = serverTime ? Date.parse(serverTime) : Date.now();
  if (!Number.isFinite(deadline) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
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

export default function TurnTimer({ match, className }: TurnTimerProps) {
  const state = match.state;
  const [remaining, setRemaining] = useState(
    state ? remainingSeconds(state.turn_deadline_at ?? match.turn_deadline_at, match.server_time) : 0
  );
  const [appearanceState, setAppearanceState] = useState<"green" | "orange" | "red" | "expired">("green");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activePlayerId = state?.current_player_id ?? null;
  const deadlineAt = state?.turn_deadline_at ?? match.turn_deadline_at ?? null;
  const decisionType = state?.decision_type ?? match.decision_type ?? null;
  const isMyTurn = state
    ? activePlayerId !== null && activePlayerId === (match.viewer_player_id ?? null)
    : false;

  // Recalculate remaining time whenever the authoritative snapshot changes.
  useEffect(() => {
    const next = state
      ? remainingSeconds(state.turn_deadline_at ?? match.turn_deadline_at, match.server_time)
      : 0;
    setRemaining(next);
    setAppearanceState(appearance(next));
  }, [match, state]);

  // Local display-only tick. The backend deadline is authoritative; this only
  // keeps the UI countdown smooth between snapshots.
  useEffect(() => {
    if (!deadlineAt || state?.status !== "IN_PROGRESS") {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }
    intervalRef.current = setInterval(() => {
      const next = remainingSeconds(deadlineAt, match.server_time);
      setRemaining(next);
      setAppearanceState(appearance(next));
    }, TICK_MS);
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [deadlineAt, match.server_time, state?.status]);

  if (!deadlineAt || state?.status !== "IN_PROGRESS") return null;

  const isWarning = appearanceState === "orange" || appearanceState === "red";
  const isCritical = appearanceState === "red";
  const isExpired = appearanceState === "expired";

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
