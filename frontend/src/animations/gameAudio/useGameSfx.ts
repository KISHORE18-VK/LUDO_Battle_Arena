/* Connects authoritative dice/coin animation sequences to game sound effects.
 *
 * Sound is presentation only: it never decides rolls, moves or timings. Each
 * new animation sequence id plays once, superseded/resynced animations stop
 * their channel, and the persisted mute preference is respected. A user
 * gesture unlocks the shared AudioContext so later async authoritative events
 * (online rolls/moves) are allowed to make sound. */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HOUSES } from "@/game/board";
import {
  ACTIVE_ANIMATION_PHASES,
  type AnimationPhase,
} from "../shared/animationConstants";
import type { DiceRollSequence } from "../dice/constants/diceConfig";
import type {
  CoinMovementPhase,
  CoinMovementSequence,
} from "../coins/hooks/useCoinMovement";
import {
  playCoinSteps,
  playDiceRoll,
  playDiceSettle,
  readGameSfxMuted,
  stopGameSfx,
  unlockGameAudio,
  writeGameSfxMuted,
} from "./gameAudio";

const ACTIVE_DICE_PHASES: ReadonlySet<AnimationPhase> = new Set(
  ACTIVE_ANIMATION_PHASES,
);

export interface GameSfxDiceSource {
  readonly sequence: DiceRollSequence | null;
  readonly phase: AnimationPhase;
}

export interface GameSfxCoinSource {
  readonly sequence: CoinMovementSequence | null;
  readonly phase: CoinMovementPhase;
}

export interface UseGameSfxOptions {
  readonly dice: GameSfxDiceSource;
  readonly coinMovement: GameSfxCoinSource;
}

export interface GameSfxController {
  readonly muted: boolean;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
}

export function useGameSfx({
  dice,
  coinMovement,
}: UseGameSfxOptions): GameSfxController {
  const [muted, setMutedState] = useState<boolean>(() => readGameSfxMuted());
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const lastDiceIdRef = useRef<number | null>(null);
  const lastCoinIdRef = useRef<number | null>(null);

  // Create/resume audio on mount and on every real user gesture so rolls and
  // moves triggered later by network snapshots are not blocked by autoplay.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const unlock = () => {
      if (!mutedRef.current) unlockGameAudio();
    };
    unlock();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    window.addEventListener("touchstart", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      window.removeEventListener("touchstart", unlock, true);
    };
  }, []);

  // Dice: one plan per authoritative roll sequence. The full tumble plays only
  // while the die is actually rolling; reduced-motion/instant rolls get a
  // single settle clack. Leaving the active phases (or muting/finishing early)
  // silences the channel, and a new sequence supersedes any old sound.
  useLayoutEffect(() => {
    const sequence = dice.sequence;
    const id = sequence?.id ?? null;
    if (id === null || !sequence) {
      lastDiceIdRef.current = null;
      stopGameSfx("dice");
      return;
    }
    const previousId = lastDiceIdRef.current;
    if (muted) {
      lastDiceIdRef.current = id;
      stopGameSfx("dice");
      return;
    }
    if (id !== previousId) {
      lastDiceIdRef.current = id;
      if (sequence.animate && ACTIVE_DICE_PHASES.has(dice.phase)) {
        playDiceRoll(sequence.value);
      } else {
        playDiceSettle(sequence.value);
      }
      return;
    }
    if (!ACTIVE_DICE_PHASES.has(dice.phase)) {
      stopGameSfx("dice");
    }
  }, [dice.phase, dice.sequence, muted]);

  // Coin movement: one house-tuned landing tap per authoritative step,
  // scheduled when the movement sequence begins. The animation controller
  // clears the sequence on cancel/finish/resync, which stops pending taps.
  useLayoutEffect(() => {
    const sequence = coinMovement.sequence;
    const id = sequence?.id ?? null;
    if (id === null || !sequence) {
      lastCoinIdRef.current = null;
      stopGameSfx("coin");
      return;
    }
    const previousId = lastCoinIdRef.current;
    if (muted || coinMovement.phase !== "MOVING" || !sequence.animate) {
      lastCoinIdRef.current = id;
      stopGameSfx("coin");
      return;
    }
    if (id !== previousId) {
      lastCoinIdRef.current = id;
      const houseId =
        HOUSES.find((house) => house.index === sequence.houseIndex)?.id ??
        HOUSES[0].id;
      playCoinSteps({
        houseId,
        tokenIndex: sequence.tokenIndex,
        stepCount: sequence.cells.length,
        stepMs: sequence.stepMs,
      });
    }
  }, [coinMovement.phase, coinMovement.sequence, muted]);

  const setMuted = useCallback((next: boolean) => {
    mutedRef.current = next;
    setMutedState(next);
    writeGameSfxMuted(next);
    if (next) {
      stopGameSfx();
    } else {
      unlockGameAudio();
    }
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted(!mutedRef.current);
  }, [setMuted]);

  // Never leave scheduled taps/tumbles ringing after leaving the battle.
  useEffect(() => () => stopGameSfx(), []);

  return { muted, setMuted, toggleMuted };
}

export default useGameSfx;
