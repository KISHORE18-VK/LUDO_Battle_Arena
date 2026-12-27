/* Connects the movement controller to authoritative game state/events.
 *
 * Only a NEW backend-confirmed movement event (TokenExitedBase,
 * TokenEnteredHomeLane or TokenMoved) carrying ordered `steps` starts a 3D
 * movement animation, and only when the token's current authoritative state
 * still matches that event's destination. Historical events on mount,
 * reconnect/resync backfill, duplicate/out-of-order events, stale events for
 * tokens that already moved on, version jumps and already-completed snapshots
 * never replay old movement. Any newer state while an animation is in flight
 * settles it immediately so an old animation can never overwrite newer state.
 * A live move that itself finishes the match (`IN_PROGRESS -> COMPLETED`)
 * still animates its final cells before settling. */

import { useLayoutEffect, useMemo, useRef } from "react";
import type { ConnectionStatus } from "@/services/realtime";
import type { EventView, PublicState } from "@/types";
import { isWebGLAvailable } from "../../shared/animationUtils";
import {
  useCoinMovement,
  type CoinMovementController,
  type CoinMovementPhase,
  type CoinMovementSequence,
} from "./useCoinMovement";
import {
  findStateToken,
  isMovementEvent,
  resolveCoinMove,
  tokenMatchesMoveDestination,
} from "../utils/coinMovePlan";

export interface UseAuthoritativeCoinMovementOptions {
  state: PublicState | null;
  events: EventView[];
  matchId: string | null;
  /** True once match.state/match.status reports completion. */
  completed: boolean;
  connection?: ConnectionStatus;
}

export interface AuthoritativeCoinMovement {
  controller: CoinMovementController;
  phase: CoinMovementPhase;
  sequence: CoinMovementSequence | null;
  isAnimating: boolean;
  animatingTokenId: string | null;
}

function latestMovementEvent(events: EventView[]): EventView | null {
  let latest: EventView | null = null;
  for (const event of events) {
    if (!isMovementEvent(event)) continue;
    if (typeof event.seq !== "number" || !Number.isFinite(event.seq)) continue;
    if (!latest || event.seq > latest.seq) latest = event;
  }
  return latest;
}

function tokenStillMatchesSequence(
  state: PublicState,
  sequence: CoinMovementSequence,
): boolean {
  const token = findStateToken(state.teams, sequence.teamId, sequence.tokenId);
  if (!token) return false;
  return tokenMatchesMoveDestination(token, sequence);
}

interface CoinMovementTracker {
  initialized: boolean;
  matchId: string | null;
  /** State version of the last rendered snapshot. */
  version: number;
  /** Highest movement event seq consumed/baselined (never animates twice). */
  lastConsumedSeq: number;
  /** `state.last_event_seq` of the last rendered snapshot. */
  stateLastEventSeq: number;
  /**
   * True between a connection drop and the first post-reconnect authoritative
   * snapshot. Only that fresh snapshot becomes the silent baseline.
   */
  awaitingResync: boolean;
  /**
   * State reference last rendered while disconnected. After the socket reports
   * "open" there can be a render before its `sync` message is applied; that
   * render still carries this exact reference and must not clear the baseline.
   */
  offlineStateRef: PublicState | null;
  status: string | null;
  /** Authoritative seq/version of an in-flight live final move, if any. */
  liveFinalSeq: number | null;
  liveFinalVersion: number;
  /** Split-update gap: a newer state snapshot whose events may arrive next. */
  pendingStateAfterSeq: number;
  pendingStateVersion: number;
  /** Whether the pending snapshot's gap is a live match-completing move. */
  pendingCompleted: boolean;
}

export function useAuthoritativeCoinMovement({
  state,
  events,
  matchId,
  completed,
  connection,
}: UseAuthoritativeCoinMovementOptions): AuthoritativeCoinMovement {
  const supports3D = useMemo(() => isWebGLAvailable(), []);
  const connectionReady = !connection || connection === "open";
  const controller = useCoinMovement({ animate: supports3D && connectionReady });
  const latestMovement = useMemo(() => latestMovementEvent(events), [events]);

  const trackerRef = useRef<CoinMovementTracker>({
    initialized: false,
    matchId: null,
    version: 0,
    lastConsumedSeq: -1,
    stateLastEventSeq: 0,
    awaitingResync: false,
    offlineStateRef: null,
    status: null,
    liveFinalSeq: null,
    liveFinalVersion: -1,
    pendingStateAfterSeq: -1,
    pendingStateVersion: -1,
    pendingCompleted: false,
  });

  // Start the movement during the commit that receives the authoritative new
  // state snapshot, before the browser paints the destination, so the piece
  // never flashes at its destination for a frame before travelling there.
  useLayoutEffect(() => {
    const tracker = trackerRef.current;
    const currentState = state;
    const version = currentState?.version ?? 0;
    const stateLastEventSeq = currentState?.last_event_seq ?? 0;
    const latestSeq = latestMovement?.seq ?? -1;
    const status = currentState?.status ?? null;
    const isMatchFinished =
      completed ||
      !currentState ||
      status === "COMPLETED" ||
      status !== "IN_PROGRESS";

    // First mount (or first real snapshot after a null state) or match switch:
    // remember where we are and never animate historical movement. Any
    // leftover animation from a previous match is cancelled and the controller
    // sequence history is forgotten so a new match's event numbering starts
    // fresh.
    if (!tracker.initialized || tracker.matchId !== matchId) {
      tracker.matchId = matchId;
      tracker.version = version;
      tracker.lastConsumedSeq = latestSeq;
      tracker.stateLastEventSeq = stateLastEventSeq;
      tracker.awaitingResync = !connectionReady;
      tracker.offlineStateRef = !connectionReady ? currentState : null;
      tracker.status = status;
      tracker.liveFinalSeq = null;
      tracker.liveFinalVersion = -1;
      tracker.pendingStateAfterSeq = -1;
      tracker.pendingStateVersion = -1;
      tracker.pendingCompleted = false;
      controller.reset();
      // Without an authoritative snapshot there is nothing to baseline yet;
      // the first snapshot that arrives later becomes the silent baseline.
      if (currentState) tracker.initialized = true;
      return;
    }

    const previousVersion = tracker.version;
    const previousStatus = tracker.status;
    const previousConsumedSeq = tracker.lastConsumedSeq;
    const previousStateEventSeq = tracker.stateLastEventSeq;
    tracker.version = version;
    tracker.stateLastEventSeq = stateLastEventSeq;
    tracker.status = status;

    const settleInFlight = () => {
      if (controller.isAnimating) controller.finishNow();
    };

    if (!connectionReady) {
      // Channel dropped: settle at the authoritative state immediately so a
      // throttled/lingering animation never continues across a reconnect. The
      // eventual synced snapshot is consumed as a silent baseline.
      tracker.awaitingResync = true;
      tracker.offlineStateRef = currentState;
      tracker.liveFinalSeq = null;
      tracker.liveFinalVersion = -1;
      tracker.pendingStateAfterSeq = -1;
      tracker.pendingStateVersion = -1;
      tracker.pendingCompleted = false;
      settleInFlight();
      return;
    }

    if (tracker.awaitingResync) {
      if (currentState === null || currentState === tracker.offlineStateRef) {
        // Still offline or the socket reported "open" before its sync snapshot
        // was applied: keep waiting for that authoritative snapshot and ignore
        // any stale/partial events.
        settleInFlight();
        return;
      }
      // First authoritative snapshot after reconnect: baseline only. Missed
      // movement that happened during the outage never animates.
      tracker.awaitingResync = false;
      tracker.offlineStateRef = null;
      tracker.lastConsumedSeq = Math.max(previousConsumedSeq, latestSeq);
      tracker.liveFinalSeq = null;
      tracker.liveFinalVersion = -1;
      tracker.pendingStateAfterSeq = -1;
      tracker.pendingStateVersion = -1;
      tracker.pendingCompleted = false;
      settleInFlight();
      return;
    }

    if (!currentState) {
      // Lost the snapshot entirely: re-baseline once it returns.
      tracker.initialized = false;
      settleInFlight();
      return;
    }

    // Any gap/backward version means a resynced/replaced snapshot, never a
    // regular single-action progression.
    const versionJump =
      previousVersion > 0 &&
      version !== previousVersion &&
      version !== previousVersion + 1;

    // Same-version split update: state arrived one render before its events.
    const matchesPendingGap =
      latestMovement !== null &&
      tracker.pendingStateVersion === version &&
      latestMovement.seq > tracker.pendingStateAfterSeq &&
      latestMovement.seq <= stateLastEventSeq;

    // A live move that completes the match transitions IN_PROGRESS ->
    // COMPLETED in the same snapshot as its movement event (or in the state
    // snapshot one update before the event in a split delivery).
    const justCompleted =
      previousStatus === "IN_PROGRESS" && status === "COMPLETED";
    const completionContext =
      justCompleted || (matchesPendingGap && tracker.pendingCompleted);
    const stateAllowsAnimation =
      (!isMatchFinished && status === "IN_PROGRESS") || completionContext;

    const newMovement =
      latestMovement &&
      latestMovement.seq > previousConsumedSeq &&
      (latestMovement.seq > previousStateEventSeq || matchesPendingGap)
        ? latestMovement
        : null;

    let started = false;
    if (newMovement && stateAllowsAnimation && !versionJump) {
      const payload = newMovement.payload;
      const teamId = typeof payload.team_id === "string" ? payload.team_id : "";
      const team = currentState.teams.find((entry) => entry.id === teamId) ?? null;
      const token =
        team && typeof payload.token_id === "string"
          ? team.tokens.find((entry) => entry.id === payload.token_id) ?? null
          : null;
      const resolved =
        team && token
          ? resolveCoinMove(team.house_index, newMovement, token.index)
          : null;
      if (
        team &&
        token &&
        resolved &&
        tokenMatchesMoveDestination(token, resolved)
      ) {
        started = controller.startMove({
          key: `${matchId ?? "match"}:move:${newMovement.seq}`,
          eventSeq: newMovement.seq,
          eventType: resolved.eventType,
          tokenId: resolved.tokenId,
          teamId: resolved.teamId,
          houseIndex: team.house_index,
          tokenIndex: resolved.tokenIndex,
          stateVersion: version,
          steps: resolved.steps,
          from: resolved.from,
          cells: resolved.cells,
        });
        if (started) {
          tracker.lastConsumedSeq = newMovement.seq;
          const liveFinalMove = completionContext && status === "COMPLETED";
          tracker.liveFinalSeq = liveFinalMove ? newMovement.seq : null;
          tracker.liveFinalVersion = liveFinalMove ? version : -1;
        }
      }
      if (!started) {
        if (
          versionJump ||
          !stateAllowsAnimation ||
          stateLastEventSeq >= newMovement.seq
        ) {
          // Historical/stale/ignored authoritative event: never reconsider it.
          tracker.lastConsumedSeq = newMovement.seq;
        }
        // Otherwise the matching state snapshot has not rendered yet (split
        // events/state updates); keep the event pending for the next render.
      }
    } else if (newMovement && (versionJump || !stateAllowsAnimation)) {
      // Resync/completion/finished snapshots consume their events silently.
      tracker.lastConsumedSeq = Math.max(tracker.lastConsumedSeq, newMovement.seq);
    }

    if (versionJump) {
      tracker.pendingStateAfterSeq = -1;
      tracker.pendingStateVersion = -1;
      tracker.pendingCompleted = false;
    } else if (version === previousVersion + 1 && stateLastEventSeq > previousStateEventSeq) {
      // Remember this snapshot's event gap in case its events render next.
      tracker.pendingStateAfterSeq = previousStateEventSeq;
      tracker.pendingStateVersion = version;
      tracker.pendingCompleted = justCompleted;
    } else if (matchesPendingGap || (version !== previousVersion && version !== 0)) {
      tracker.pendingStateAfterSeq = -1;
      tracker.pendingStateVersion = -1;
      tracker.pendingCompleted = false;
    }

    if (started) return;

    // No new eligible event started: settle an in-flight animation if the
    // world has moved on (newer snapshot/resync, token moved on, or external
    // completion) unless it is this exact snapshot's live final move.
    if (controller.isAnimating && controller.sequence) {
      const sequence = controller.sequence;
      const sameSnapshot = sequence.stateVersion === version;
      const tokenMovedOn = !tokenStillMatchesSequence(currentState, sequence);
      const liveFinalMove =
        sameSnapshot &&
        tracker.liveFinalSeq === sequence.eventSeq &&
        tracker.liveFinalVersion === version &&
        latestMovement?.seq === sequence.eventSeq &&
        !tokenMovedOn;
      if (
        versionJump ||
        !sameSnapshot ||
        tokenMovedOn ||
        (isMatchFinished && !liveFinalMove)
      ) {
        controller.finishNow();
      }
    }
  }, [
    completed,
    connectionReady,
    controller,
    latestMovement,
    matchId,
    state,
  ]);

  return useMemo<AuthoritativeCoinMovement>(
    () => ({
      controller,
      phase: controller.phase,
      sequence: controller.sequence,
      isAnimating: controller.isAnimating,
      animatingTokenId: controller.animatingTokenId,
    }),
    [controller],
  );
}

export default useAuthoritativeCoinMovement;
