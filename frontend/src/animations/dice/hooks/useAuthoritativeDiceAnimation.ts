/* Connects the lifecycle controller to authoritative game state/events.
 *
 * This hook owns the "is this a new backend-confirmed roll?" decision so the
 * 3D dice never spins for historical rolls, reconnects, resync backfill or
 * unrelated state changes. It never generates a dice value. */

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ConnectionStatus } from "@/services/realtime";
import type { EventView, PublicState } from "@/types";
import { isWebGLAvailable } from "../../shared/animationUtils";
import type { AnimationPhase } from "../../shared/animationConstants";
import type { DiceRollSequence } from "../constants/diceConfig";
import { isValidDiceValue } from "../utils/diceOrientation";
import {
  useDiceAnimation,
  type DiceAnimationController,
} from "./useDiceAnimation";

export interface UseAuthoritativeDiceOptions {
  state: PublicState | null;
  events: EventView[];
  matchId: string | null;
  /** True once match.state/match.status reports completion. */
  completed: boolean;
  connection?: ConnectionStatus;
  error?: string | null;
}

export interface AuthoritativeDice {
  controller: DiceAnimationController;
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  isAnimating: boolean;
  /** Value the die should present (authoritative target or in-flight result). */
  displayValue: number | null;
}

interface LatestRollEvent {
  seq: number;
  value: number;
}

/** Most recent authoritative DiceRolled event with a valid face value. */
function latestDiceRolledEvent(events: EventView[]): LatestRollEvent | null {
  let latest: LatestRollEvent | null = null;
  for (const event of events) {
    if (event.type !== "DiceRolled") continue;
    const dice = event.payload.dice;
    if (!isValidDiceValue(dice)) continue;
    if (!latest || event.seq > latest.seq) {
      latest = { seq: event.seq, value: dice };
    }
  }
  return latest;
}

export function useAuthoritativeDiceAnimation({
  state,
  events,
  matchId,
  completed,
  connection,
  error,
}: UseAuthoritativeDiceOptions): AuthoritativeDice {
  const supports3D = useMemo(() => isWebGLAvailable(), []);
  const connectionReady = !connection || connection === "open";
  const controller = useDiceAnimation({ animate: supports3D && connectionReady });
  const latestRollEvent = useMemo(() => latestDiceRolledEvent(events), [events]);
  const trackerRef = useRef<{
    initialized: boolean;
    matchId: string | null;
    version: number;
    rollCount: number;
    lastRollEventSeq: number;
    stateLastEventSeq: number;
    disconnected: boolean;
    lastPlayerId: string | null;
  }>({
    initialized: false,
    matchId: null,
    version: 0,
    rollCount: 0,
    lastRollEventSeq: -1,
    stateLastEventSeq: 0,
    disconnected: false,
    lastPlayerId: null,
  });

  // Start the animation during the commit that receives the authoritative
  // result, before the browser paints the new state. Otherwise the result
  // panel can reveal the number for one frame before the die begins rolling.
  useLayoutEffect(() => {
    const tracker = trackerRef.current;
    const currentState = state;
    const version = currentState?.version ?? 0;
    const rollCount = currentState?.roll_count ?? 0;
    const stateLastEventSeq = currentState?.last_event_seq ?? 0;
    const latestSeq = latestRollEvent?.seq ?? -1;
    const playerId = currentState?.current_player_id ?? null;
    const isMatchFinished =
      completed ||
      !currentState ||
      currentState.status === "COMPLETED" ||
      currentState.status !== "IN_PROGRESS";

    if (!tracker.initialized || tracker.matchId !== matchId) {
      tracker.initialized = true;
      tracker.matchId = matchId;
      tracker.version = version;
      tracker.rollCount = rollCount;
      tracker.lastRollEventSeq = latestSeq;
      tracker.stateLastEventSeq = stateLastEventSeq;
      tracker.disconnected = !connectionReady;
      tracker.lastPlayerId = playerId;
      if (controller.phase !== "IDLE") controller.reset();
      return;
    }

    const previousVersion = tracker.version;
    const previousRollCount = tracker.rollCount;
    const previousEventSeq = tracker.lastRollEventSeq;
    const previousStateEventSeq = tracker.stateLastEventSeq;
    const previousPlayerId = tracker.lastPlayerId;

    tracker.version = version;
    tracker.rollCount = rollCount;
    tracker.lastRollEventSeq = Math.max(previousEventSeq, latestSeq);
    tracker.stateLastEventSeq = stateLastEventSeq;
    tracker.lastPlayerId = playerId;
    if (!connectionReady) tracker.disconnected = true;

    if (!currentState) {
      if (controller.isAnimating) controller.reset();
      return;
    }

    // A roll event only counts when it is newer than both the last event we
    // saw and the state snapshot we already held: this ignores historical
    // event backfill on reconnect/resync while still catching split updates.
    const newRollEvent =
      latestSeq > previousEventSeq &&
      latestSeq > previousStateEventSeq &&
      latestRollEvent !== null;
    const rollCountAdvanced = rollCount > previousRollCount;

    if (newRollEvent || rollCountAdvanced) {
      const rawValue = isValidDiceValue(currentState.dice_value)
        ? currentState.dice_value
        : newRollEvent
          ? latestRollEvent!.value
          : null;
      const rollKey =
        latestRollEvent && rawValue !== null && latestRollEvent.value === rawValue
          ? `${matchId ?? "match"}:evt:${latestRollEvent.seq}`
          : `${matchId ?? "match"}:roll:${rollCount}:${String(rawValue)}`;
      const versionJump = previousVersion > 0 && version - previousVersion > 1;
      const canAnimate =
        rawValue !== null &&
        !isMatchFinished &&
        connectionReady &&
        !tracker.disconnected &&
        !versionJump;
      if (canAnimate) {
        controller.startRoll(rawValue, rollKey);
      }
      if (connectionReady) tracker.disconnected = false;
      return;
    }

    // No new roll: settle immediately if the match ended, the turn changed,
    // or the channel dropped while the die was still tumbling.
    if (controller.isAnimating) {
      const turnChanged = previousPlayerId !== playerId;
      if (isMatchFinished || turnChanged || !connectionReady) {
        controller.finishNow();
      }
    }
    if (connectionReady) tracker.disconnected = false;
  }, [
    completed,
    connectionReady,
    controller,
    latestRollEvent,
    matchId,
    state,
  ]);

  // Surface roll/action failures through the lifecycle ERROR state without
  // ever fabricating a face; clear back to IDLE when the parent clears error.
  useEffect(() => {
    if (error) {
      if (controller.phase !== "ERROR") controller.fail();
    } else if (controller.phase === "ERROR") {
      controller.reset();
    }
  }, [controller, error]);

  const stateValue = state?.dice_value ?? null;
  return useMemo<AuthoritativeDice>(
    () => ({
      controller,
      phase: controller.phase,
      sequence: controller.sequence,
      isAnimating: controller.isAnimating,
      displayValue:
        controller.isAnimating && controller.displayValue !== null
          ? controller.displayValue
          : stateValue,
    }),
    [controller, stateValue],
  );
}

export default useAuthoritativeDiceAnimation;
