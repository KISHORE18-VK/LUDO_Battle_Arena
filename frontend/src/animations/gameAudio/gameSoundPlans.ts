/* Pure sound-design plans for moment-to-moment battle feedback:
 * dice rolls and per-cell character-coin steps.
 *
 * Plans are plain timed events (tone / filtered noise) and never touch game
 * state. They reuse the six-house tunings from the cinematics sound module so
 * each house's pieces sound related to its capture/victory cues. A single
 * shared WebAudio scheduler (`gameAudio.ts`) plays them with zero audio assets. */

import type { HouseId } from "@/types";
import { COIN_MOVEMENT } from "../coins/constants/coinAnimationConfig";
import {
  degreeFreq,
  profileFor,
  type NoiseEvent,
  type ToneEvent,
} from "../coins/cinematics/cinematicSoundPlans";
import type { DiceValue } from "../dice/constants/diceConfig";

/** The subset of sound events used by game feedback (no bells/reverb tails). */
export type GameSoundEvent = ToneEvent | NoiseEvent;

const tone = (
  at: number,
  freq: number,
  duration: number,
  wave: ToneEvent["wave"],
  volume: number,
  extra: Partial<ToneEvent> = {},
): ToneEvent => ({ kind: "tone", at, freq, duration, wave, volume, ...extra });

const noise = (
  at: number,
  freq: number,
  duration: number,
  filter: NoiseEvent["filter"],
  volume: number,
  extra: Partial<NoiseEvent> = {},
): NoiseEvent => ({ kind: "noise", at, freq, duration, filter, volume, ...extra });

/* ------------------------------- dice roll ------------------------------- */

/**
 * Contact instants (seconds) for the tumbling die. They follow the dice
 * lifecycle: launch + roll (0-850ms), decaying bounces (850-1180ms), then a
 * final settle clack (1180-1450ms) that lands before RESULT_DISPLAYED.
 * The last offset leaves room for the tone tail inside DICE_TIMING.totalMs.
 */
const DICE_CLACK_OFFSETS: readonly number[] = [
  0.1, 0.27, 0.42, 0.56, 0.69, 0.8, 0.9, 0.99, 1.07, 1.15, 1.21, 1.29,
];

/** Neutral ivory/wood die roll: throw whoosh, tumbling clacks, settle accent. */
export function diceRollSoundPlan(value: DiceValue | null = null): GameSoundEvent[] {
  const events: GameSoundEvent[] = [
    noise(0, 620, 0.18, "bandpass", 0.022, { sweepTo: 1900, q: 0.9 }),
  ];
  // The authoritative face only nudges tuning, so every roll sounds like the
  // same physical die while different results vary slightly in pitch.
  const basePitch = 202 + ((value ?? 3) - 3) * 8;
  DICE_CLACK_OFFSETS.forEach((at, index) => {
    const final = index === DICE_CLACK_OFFSETS.length - 1;
    const progress = index / (DICE_CLACK_OFFSETS.length - 1);
    const pitch = basePitch * (1 + progress * 0.38) * (final ? 1.12 : 1);
    const weight = final ? 1.3 : 1 - progress * 0.35;
    events.push(
      tone(at, pitch, final ? 0.095 : 0.055, "triangle", 0.06 * weight, {
        slideTo: pitch * 0.62,
        attack: 0.002,
      }),
      noise(at, 2800 + progress * 900, final ? 0.035 : 0.022, "highpass", 0.028 * weight, {
        q: 0.8,
      }),
    );
  });
  return events;
}

/** Short single-die clack for reduced-motion / instant-settle rolls. */
export function diceSettleSoundPlan(value: DiceValue | null = null): GameSoundEvent[] {
  const pitch = 202 + ((value ?? 3) - 3) * 8;
  return [
    tone(0, pitch, 0.09, "triangle", 0.07, {
      slideTo: pitch * 0.62,
      attack: 0.002,
    }),
    noise(0, 3200, 0.03, "highpass", 0.03, { q: 0.8 }),
  ];
}

/* ------------------------------ coin steps ------------------------------- */

/** Hard cap so malformed payloads can never schedule an unbounded plan. */
export const COIN_STEP_MAX_COUNT = 64;

/** Gentle scale walk so repeated hops stay musical rather than monotone. */
const COIN_STEP_WALK: readonly number[] = [0, 1, 2, 1, 0, 2];

export interface CoinStepSoundInput {
  readonly houseId: HouseId;
  /** Token index 0..3 picks the character voice within the house tuning. */
  readonly tokenIndex?: number;
  /** Authoritative movement step count (one tap per hop landing). */
  readonly stepCount: number;
  /** Duration of one cell hop; defaults to COIN_MOVEMENT.stepMs. */
  readonly stepMs?: number;
}

/**
 * One short house-tuned landing tap per authoritative step. Step i lands at
 * `(i + 1) * stepMs`, matching the coin animation's hop boundaries; the final
 * landing is slightly longer and accented. The tail fits inside the animation's
 * settle window (COIN_MOVEMENT.settleMs).
 */
export function coinStepSoundPlan(input: CoinStepSoundInput): GameSoundEvent[] {
  const profile = profileFor(input.houseId);
  const rawCount = Number.isFinite(input.stepCount) ? Math.trunc(input.stepCount) : 0;
  const count = Math.max(0, Math.min(COIN_STEP_MAX_COUNT, rawCount));
  const rawStepMs = input.stepMs ?? COIN_MOVEMENT.stepMs;
  const stepMs =
    Number.isFinite(rawStepMs) && rawStepMs > 0 ? rawStepMs : COIN_MOVEMENT.stepMs;
  const tokenIndex =
    ((Math.max(0, Math.trunc(input.tokenIndex ?? 0)) % 4) + 4) % 4;

  const events: GameSoundEvent[] = [];
  for (let index = 0; index < count; index += 1) {
    const accent = index === count - 1;
    const at = ((index + 1) * stepMs) / 1000;
    const degree =
      4 + tokenIndex + COIN_STEP_WALK[index % COIN_STEP_WALK.length];
    const freq = degreeFreq(profile, degree);
    events.push(
      tone(at, freq, accent ? 0.11 : 0.07, profile.pad, accent ? 0.075 : 0.05, {
        slideTo: freq * 0.7,
        attack: 0.002,
      }),
      noise(at, 2800 + (index % 3) * 280, accent ? 0.03 : 0.018, "highpass", accent ? 0.032 : 0.022, {
        q: 0.9,
      }),
    );
  }
  return events;
}
