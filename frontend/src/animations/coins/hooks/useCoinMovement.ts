/* Movement animation lifecycle controller for character miniatures.
 *
 * A sequence is started only from an authoritative engine event carrying
 * ordered `steps`; the controller animates exactly those steps and finishes at
 * the authoritative destination. Every timer/sequence is generation-guarded so
 * a superseded, finished or unmounted animation can never overwrite a newer
 * state. Rendering itself is performed by the 3D layer from the returned
 * sequence; this hook only owns lifecycle state. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prefersReducedMotion } from "../../shared/animationUtils";
import { COIN_MOVEMENT } from "../constants/coinAnimationConfig";
import type { CoinBoardPoint } from "../utils/coinPathAnimator";
import { coinMoveDurationMs } from "../utils/coinPathAnimator";
import type { MovementEventType } from "../utils/coinMovePlan";
import type { MoveStepView } from "@/types";

export type CoinMovementPhase = "IDLE" | "MOVING";

export interface CoinMoveStartInput {
  /** Authoritative identity (match + event seq); duplicates are ignored. */
  readonly key: string;
  readonly eventSeq: number;
  readonly eventType: MovementEventType;
  readonly tokenId: string;
  readonly teamId: string;
  readonly houseIndex: number;
  readonly tokenIndex: number;
  /** State version of the snapshot that carried the event. */
  readonly stateVersion: number;
  readonly steps: readonly MoveStepView[];
  /** Origin board-pixel anchor (base slot or previous cell). */
  readonly from: CoinBoardPoint;
  /** Ordered destination cell centres, one per authoritative step. */
  readonly cells: readonly CoinBoardPoint[];
}

export interface CoinMovementSequence {
  /** Monotonic animation id used to guard timers/frames against stale state. */
  readonly id: number;
  readonly key: string;
  readonly eventSeq: number;
  readonly eventType: MovementEventType;
  readonly tokenId: string;
  readonly teamId: string;
  readonly houseIndex: number;
  readonly tokenIndex: number;
  readonly stateVersion: number;
  readonly steps: readonly MoveStepView[];
  readonly from: CoinBoardPoint;
  readonly cells: readonly CoinBoardPoint[];
  readonly stepMs: number;
  readonly settleMs: number;
  readonly durationMs: number;
  /** performance.now() timestamp when the move animation began. */
  readonly startedAt: number;
  /** false = reduced-motion / instant settle (sequence is not exposed). */
  readonly animate: boolean;
}

export interface UseCoinMovementOptions {
  /** When false (no WebGL, reduced motion), moves settle without animating. */
  animate?: boolean;
}

export interface CoinMovementController {
  phase: CoinMovementPhase;
  sequence: CoinMovementSequence | null;
  isAnimating: boolean;
  animatingTokenId: string | null;
  /** Start animating an authoritative move. Returns false if ignored. */
  startMove: (input: CoinMoveStartInput) => boolean;
  /** Snap to the authoritative destination immediately (resync/completion/tab hidden). */
  finishNow: () => void;
  /** Abort the active animation without starting a new one. */
  cancel: () => void;
  /** Abort the active animation and forget seen event seqs (match switch/unmount-safe). */
  reset: () => void;
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export function useCoinMovement(
  options: UseCoinMovementOptions = {},
): CoinMovementController {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [phaseState, setPhaseState] = useState<CoinMovementPhase>("IDLE");
  const [sequenceState, setSequenceState] = useState<CoinMovementSequence | null>(null);

  const phaseRef = useRef<CoinMovementPhase>("IDLE");
  const sequenceRef = useRef<CoinMovementSequence | null>(null);
  const activeKeyRef = useRef<string | null>(null);
  const lastEventSeqRef = useRef<number>(-1);
  const generationRef = useRef(0);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const mountedRef = useRef(false);

  const clearTimers = useCallback(() => {
    const timers = timersRef.current;
    timersRef.current = [];
    for (const timer of timers) clearTimeout(timer);
  }, []);

  const setPhase = useCallback((next: CoinMovementPhase) => {
    if (phaseRef.current === next) return;
    phaseRef.current = next;
    if (mountedRef.current) setPhaseState(next);
  }, []);

  const clearSequence = useCallback(() => {
    if (sequenceRef.current !== null) {
      sequenceRef.current = null;
      if (mountedRef.current) setSequenceState(null);
    }
  }, []);

  const settle = useCallback(() => {
    clearTimers();
    generationRef.current += 1;
    activeKeyRef.current = null;
    clearSequence();
    setPhase("IDLE");
  }, [clearSequence, clearTimers, setPhase]);

  const startMove = useCallback(
    (input: CoinMoveStartInput): boolean => {
      if (!mountedRef.current) return false;
      if (!Number.isFinite(input.eventSeq) || input.eventSeq < 0) return false;
      if (!input.key || input.tokenId.length === 0) return false;
      if (input.cells.length === 0 || input.steps.length !== input.cells.length) {
        return false;
      }

      // Duplicate or out-of-order event: never restart, never move backwards.
      if (input.eventSeq <= lastEventSeqRef.current) return false;
      // Duplicate delivery of the key currently animating.
      if (activeKeyRef.current === input.key && phaseRef.current !== "IDLE") {
        return false;
      }

      const shouldAnimate =
        optionsRef.current.animate !== false &&
        !prefersReducedMotion() &&
        input.cells.length > 0;
      lastEventSeqRef.current = input.eventSeq;

      if (!shouldAnimate) {
        // Settle any older move so the board reflects the newer state at once.
        if (phaseRef.current !== "IDLE" || sequenceRef.current !== null) settle();
        return false;
      }

      // A newer authoritative move supersedes an in-flight one. Clearing the
      // timers + bumping the generation means the old completion callback is a
      // guaranteed no-op and cannot clear or overwrite the new sequence.
      clearTimers();
      generationRef.current += 1;
      const id = generationRef.current;
      const durationMs = coinMoveDurationMs(input.cells.length);
      const sequence: CoinMovementSequence = {
        id,
        key: input.key,
        eventSeq: input.eventSeq,
        eventType: input.eventType,
        tokenId: input.tokenId,
        teamId: input.teamId,
        houseIndex: input.houseIndex,
        tokenIndex: input.tokenIndex,
        stateVersion: input.stateVersion,
        steps: input.steps.map((step) => ({ ...step })),
        from: { x: input.from.x, y: input.from.y },
        cells: input.cells.map((cell) => ({ x: cell.x, y: cell.y })),
        stepMs: COIN_MOVEMENT.stepMs,
        settleMs: COIN_MOVEMENT.settleMs,
        durationMs,
        startedAt: nowMs(),
        animate: true,
      };

      activeKeyRef.current = input.key;
      sequenceRef.current = sequence;
      setSequenceState(sequence);
      setPhase("MOVING");

      const timer = setTimeout(() => {
        if (!mountedRef.current || generationRef.current !== id) return;
        if (sequenceRef.current?.id !== id) return;
        timersRef.current = [];
        activeKeyRef.current = null;
        sequenceRef.current = null;
        setSequenceState(null);
        setPhase("IDLE");
      }, durationMs);
      timersRef.current.push(timer);
      return true;
    },
    [clearTimers, settle, setPhase],
  );

  const finishNow = useCallback(() => {
    settle();
  }, [settle]);

  const cancel = useCallback(() => {
    settle();
  }, [settle]);

  const reset = useCallback(() => {
    settle();
    lastEventSeqRef.current = -1;
  }, [settle]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      clearTimers();
      activeKeyRef.current = null;
      sequenceRef.current = null;
    };
  }, [clearTimers]);

  // Tab hidden / page hide: snap to the authoritative destination instead of
  // letting a throttled animation linger or resume stale after returning.
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return undefined;
    }
    const handleVisibility = () => {
      if (document.hidden && phaseRef.current !== "IDLE") settle();
    };
    const handlePageHide = () => {
      if (phaseRef.current !== "IDLE") settle();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [settle]);

  return useMemo<CoinMovementController>(
    () => ({
      phase: phaseState,
      sequence: sequenceState,
      isAnimating: phaseState === "MOVING" && sequenceState !== null,
      animatingTokenId:
        phaseState === "MOVING" && sequenceState !== null ? sequenceState.tokenId : null,
      startMove,
      finishNow,
      cancel,
      reset,
    }),
    [cancel, finishNow, phaseState, reset, sequenceState, startMove],
  );
}

export default useCoinMovement;
