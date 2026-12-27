/* Dice animation lifecycle controller.
 *
 * States:
 *   IDLE -> ROLLING -> BOUNCING -> SETTLING -> RESULT_DISPLAYED
 *        -> FADING_OUT -> HIDDEN
 *   ERROR is entered for invalid results or render failures and clears back
 *   to IDLE once the caller clears the error.
 *
 * The hook never generates a dice value. Callers pass the authoritative result
 * returned by the backend (or local engine) and the hook animates towards it.
 * React state only changes at phase boundaries, never per frame. Every timer
 * is generation-guarded so stale callbacks cannot update a newer roll or a
 * newer turn, and all timers are cleared on unmount. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ACTIVE_ANIMATION_PHASES,
  VISIBLE_ANIMATION_PHASES,
  type AnimationPhase,
} from "../../shared/animationConstants";
import { prefersReducedMotion } from "../../shared/animationUtils";
import {
  DICE_TIMING,
  type DiceRollSequence,
  type DiceValue,
} from "../constants/diceConfig";
import { isValidDiceValue } from "../utils/diceOrientation";

export type DiceAnimationPhase = AnimationPhase;

export interface UseDiceAnimationOptions {
  /** When false (no WebGL), rolls settle immediately on the authoritative face. */
  animate?: boolean;
  onComplete?: (value: DiceValue) => void;
  onPhaseChange?: (phase: DiceAnimationPhase) => void;
}

export interface DiceAnimationController {
  phase: DiceAnimationPhase;
  sequence: DiceRollSequence | null;
  /** Authoritative value the 3D die should show (result of the current/last roll). */
  displayValue: DiceValue | null;
  /** True only while the die is physically rolling (ROLLING/BOUNCING/SETTLING). */
  isAnimating: boolean;
  /** True while the temporary on-board overlay should be visible. */
  isVisible: boolean;
  /** Start tumbling towards an authoritative value. Returns false if ignored. */
  startRoll: (value: number, rollKey?: string) => boolean;
  /** Abort without completing (turn change, match end, unmount). */
  cancel: () => void;
  /** Snap to the exact authoritative target immediately (tab hidden, disconnect). */
  finishNow: () => void;
  /** Return to IDLE and clear any displayed roll result. */
  reset: () => void;
  /** Enter the safe ERROR state without fabricating a result. */
  fail: () => void;
}

const ACTIVE_PHASES: ReadonlySet<DiceAnimationPhase> = new Set(
  ACTIVE_ANIMATION_PHASES,
);
const VISIBLE_PHASES: ReadonlySet<DiceAnimationPhase> = new Set(
  VISIBLE_ANIMATION_PHASES,
);

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export function useDiceAnimation(
  options: UseDiceAnimationOptions = {},
): DiceAnimationController {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [phaseState, setPhaseState] = useState<DiceAnimationPhase>("IDLE");
  const [sequenceState, setSequenceState] = useState<DiceRollSequence | null>(null);
  const [displayState, setDisplayState] = useState<DiceValue | null>(null);

  const phaseRef = useRef<DiceAnimationPhase>("IDLE");
  const sequenceRef = useRef<DiceRollSequence | null>(null);
  const displayRef = useRef<DiceValue | null>(null);
  const activeKeyRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const completedSequenceIdRef = useRef<number | null>(null);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const mountedRef = useRef(false);

  const clearTimers = useCallback(() => {
    const timers = timersRef.current;
    timersRef.current = [];
    for (const timer of timers) clearTimeout(timer);
  }, []);

  /** Capture the current generation so a stale callback becomes a no-op. */
  const schedule = useCallback((delay: number, callback: () => void) => {
    const generation = generationRef.current;
    const timer = setTimeout(() => {
      if (!mountedRef.current || generationRef.current !== generation) return;
      callback();
    }, delay);
    timersRef.current.push(timer);
  }, []);

  const setPhase = useCallback((next: DiceAnimationPhase) => {
    if (phaseRef.current === next) return;
    phaseRef.current = next;
    if (mountedRef.current) setPhaseState(next);
    optionsRef.current.onPhaseChange?.(next);
  }, []);

  const clearSequence = useCallback(() => {
    if (sequenceRef.current !== null) {
      sequenceRef.current = null;
      if (mountedRef.current) setSequenceState(null);
    }
    if (displayRef.current !== null) {
      displayRef.current = null;
      if (mountedRef.current) setDisplayState(null);
    }
  }, []);

  const notifyComplete = useCallback((sequence: DiceRollSequence) => {
    if (completedSequenceIdRef.current === sequence.id) return;
    completedSequenceIdRef.current = sequence.id;
    optionsRef.current.onComplete?.(sequence.value);
  }, []);

  /**
   * Show the settled face briefly, then fade the temporary overlay out and
   * enter HIDDEN. Timers are generation-guarded, so starting a new roll during
   * RESULT_DISPLAYED or FADING_OUT cancels the pending hide cleanly.
   */
  const showResultThenHide = useCallback(
    (sequence: DiceRollSequence) => {
      setPhase("RESULT_DISPLAYED");
      notifyComplete(sequence);
      schedule(DICE_TIMING.resultHoldMs, () => {
        setPhase("FADING_OUT");
        schedule(DICE_TIMING.fadeOutMs, () => {
          // Clean up the temporary animation state once the overlay is gone.
          timersRef.current = [];
          if (sequenceRef.current?.id === sequence.id) clearSequence();
          setPhase("HIDDEN");
        });
      });
    },
    [clearSequence, notifyComplete, schedule, setPhase],
  );

  const returnToIdle = useCallback(() => {
    clearTimers();
    generationRef.current += 1;
    activeKeyRef.current = null;
    clearSequence();
    if (phaseRef.current !== "IDLE") {
      phaseRef.current = "IDLE";
      if (mountedRef.current) setPhaseState("IDLE");
      optionsRef.current.onPhaseChange?.("IDLE");
    }
  }, [clearSequence, clearTimers]);

  const fail = useCallback(() => {
    clearTimers();
    generationRef.current += 1;
    activeKeyRef.current = null;
    clearSequence();
    if (phaseRef.current !== "ERROR") {
      phaseRef.current = "ERROR";
      if (mountedRef.current) setPhaseState("ERROR");
      optionsRef.current.onPhaseChange?.("ERROR");
    }
  }, [clearSequence, clearTimers]);

  const startRoll = useCallback(
    (rawValue: number, rollKey?: string): boolean => {
      if (!mountedRef.current) return false;

      if (!isValidDiceValue(rawValue)) {
        // Never fabricate a face for an invalid backend payload.
        fail();
        return false;
      }
      const value: DiceValue = rawValue;

      // Reject a duplicate trigger for the same authoritative roll even while
      // its result is being displayed/faded or after it has been hidden.
      if (
        typeof rollKey === "string" &&
        activeKeyRef.current === rollKey &&
        phaseRef.current !== "IDLE"
      ) {
        return false;
      }

      if (ACTIVE_PHASES.has(phaseRef.current)) {
        const canSupersede =
          typeof rollKey === "string" &&
          activeKeyRef.current !== null &&
          rollKey !== activeKeyRef.current;
        if (!canSupersede) {
          // Duplicate trigger for the roll already in progress.
          return false;
        }
      }

      clearTimers();
      const id = generationRef.current + 1;
      generationRef.current = id;
      activeKeyRef.current = rollKey ?? null;

      const shouldAnimate =
        optionsRef.current.animate !== false && !prefersReducedMotion();

      const sequence: DiceRollSequence = {
        id,
        value,
        rollKey: rollKey ?? null,
        startedAt: nowMs(),
        animate: shouldAnimate,
      };
      sequenceRef.current = sequence;
      displayRef.current = value;
      setSequenceState(sequence);
      setDisplayState(value);

      if (!shouldAnimate) {
        // Reduced motion / no WebGL: skip the tumble but still show the
        // settled face briefly, fade out and clean up the overlay.
        showResultThenHide(sequence);
        return true;
      }

      setPhase("ROLLING");
      schedule(DICE_TIMING.rollMs, () => setPhase("BOUNCING"));
      schedule(DICE_TIMING.rollMs + DICE_TIMING.bounceMs, () => setPhase("SETTLING"));
      schedule(DICE_TIMING.totalMs, () => showResultThenHide(sequence));

      return true;
    },
    [clearTimers, fail, schedule, setPhase, showResultThenHide],
  );

  const finishNow = useCallback(() => {
    const sequence = sequenceRef.current;
    if (!sequence || !ACTIVE_PHASES.has(phaseRef.current)) return;
    // Keep the same sequence id so Dice3D continues showing the same roll but
    // settle on the exact deterministic target orientation. The normal
    // result-hold and fade-out still run so the overlay cleans itself up.
    clearTimers();
    generationRef.current += 1;
    showResultThenHide(sequence);
  }, [clearTimers, showResultThenHide]);

  const cancel = useCallback(() => {
    returnToIdle();
  }, [returnToIdle]);

  // Component unmount: cancel every timer and ignore any late callback.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      clearTimers();
      activeKeyRef.current = null;
      sequenceRef.current = null;
      displayRef.current = null;
    };
  }, [clearTimers]);

  // Browser tab visibility: settle on the known authoritative result when the
  // tab is hidden so a throttled animation cannot linger or go stale. The
  // result hold/fade timers still remove the overlay afterwards.
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return undefined;
    }
    const handleVisibility = () => {
      if (document.hidden && ACTIVE_PHASES.has(phaseRef.current)) finishNow();
    };
    const handlePageHide = () => {
      if (ACTIVE_PHASES.has(phaseRef.current)) finishNow();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [finishNow]);

  return useMemo<DiceAnimationController>(
    () => ({
      phase: phaseState,
      sequence: sequenceState,
      displayValue: displayState,
      isAnimating: ACTIVE_PHASES.has(phaseState),
      isVisible: VISIBLE_PHASES.has(phaseState),
      startRoll,
      cancel,
      finishNow,
      reset: returnToIdle,
      fail,
    }),
    [phaseState, sequenceState, displayState, startRoll, cancel, finishNow, returnToIdle, fail],
  );
}

export default useDiceAnimation;
