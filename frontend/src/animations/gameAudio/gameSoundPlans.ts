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
  profileFor,
  type NoiseEvent,
  type ToneEvent,
} from "../coins/cinematics/cinematicSoundPlans";
import type { DiceValue } from "../dice/constants/diceConfig";

/** The subset of sound events used by game feedback (no bells/reverb tails). */
export type GameSoundEvent = ToneEvent | NoiseEvent;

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
 * Contact instants (seconds) for the tumbling die on a wooden board. They
 * follow the dice lifecycle: launch + roll (0-850ms), decaying bounces
 * (850-1180ms), then a final settle clack that lands before RESULT_DISPLAYED.
 * The last offset leaves room for the tail inside DICE_TIMING.totalMs.
 */
const DICE_CONTACT_OFFSETS: readonly number[] = [
  0.04, 0.105, 0.18, 0.265, 0.36, 0.47, 0.59, 0.725, 0.875, 1.04, 1.215, 1.29,
];

/** Per-contact timbre jitter so repeated bounces never sound mechanical. */
const DICE_CONTACT_JITTER: readonly number[] = [
  0.94, 1.07, 0.98, 1.1, 0.89, 1.04, 0.96, 1.09, 0.92, 1.03, 0.95, 1.0,
];

/**
 * Wooden-dice-on-wooden-board clatter built from resonant filtered-noise
 * knocks only (no pitched tones, no highpass hiss, no sharp plastic tick).
 * Each contact layers a rounded low wood body (~360 Hz, high Q), a hollow
 * woody "tock" an octave above, a soft contact transient while bounces still
 * have energy, and a low board resonance on the heaviest hits. The final flat
 * settle lands slightly firmer and longer than the preceding dying bounce.
 */
export function diceRollSoundPlan(value: DiceValue | null = null): GameSoundEvent[] {
  const face = (value ?? 3) - 3;
  const events: GameSoundEvent[] = [
    // Faint wooden roll as the die leaves the hand and skims the board.
    noise(0.01, 420 + face * 8, 0.16, "bandpass", 0.01, {
      sweepTo: 270,
      q: 1.0,
    }),
  ];

  DICE_CONTACT_OFFSETS.forEach((at, index) => {
    const final = index === DICE_CONTACT_OFFSETS.length - 1;
    const progress = index / (DICE_CONTACT_OFFSETS.length - 1);
    const jitter = DICE_CONTACT_JITTER[index] ?? 1;
    const weight = final ? 0.94 : Math.max(0.3, 1 - progress * 0.5);
    const bodyCenter = Math.round((365 + face * 7) * jitter);

    // Rounded wooden body of the die meeting the board.
    events.push(
      noise(
        at,
        bodyCenter,
        final ? 0.09 : 0.062,
        "bandpass",
        (final ? 0.078 : 0.066) * weight,
        { q: 3.1 },
      ),
    );
    // Second woody mode gives the hollow "tock" character.
    events.push(
      noise(
        at,
        Math.round(bodyCenter * 2.05),
        final ? 0.065 : 0.048,
        "bandpass",
        (final ? 0.062 : 0.05) * weight,
        { q: 3.8 },
      ),
    );
    // Soft wooden contact transient; fades out as bounces lose energy.
    if (progress < 0.68 || final) {
      events.push(
        noise(
          at,
          Math.round(bodyCenter * 3.9),
          final ? 0.03 : 0.022,
          "bandpass",
          0.02 * weight,
          { q: 2.2 },
        ),
      );
    }
    // Low board resonance on the heaviest impacts and the final settle.
    if (progress < 0.38 || final) {
      events.push(
        noise(
          at,
          Math.round((165 + face * 4) * jitter),
          0.072,
          "lowpass",
          0.032 * weight,
          { q: 1.0 },
        ),
      );
    }
  });
  return events;
}

/** Short single wooden-die knock on the board for reduced-motion rolls. */
export function diceSettleSoundPlan(value: DiceValue | null = null): GameSoundEvent[] {
  const face = (value ?? 3) - 3;
  const bodyCenter = 365 + face * 7;
  return [
    noise(0, bodyCenter, 0.082, "bandpass", 0.08, { q: 3.1 }),
    noise(0, Math.round(bodyCenter * 2.05), 0.06, "bandpass", 0.065, { q: 3.8 }),
    noise(0, Math.round(bodyCenter * 3.9), 0.026, "bandpass", 0.026, { q: 2.2 }),
    noise(0, 165 + face * 4, 0.065, "lowpass", 0.035, { q: 1.0 }),
  ];
}

/* ------------------------------ coin steps ------------------------------- */

/** Hard cap so malformed payloads can never schedule an unbounded plan. */
export const COIN_STEP_MAX_COUNT = 64;

/** Tiny per-hop variation so repeated wooden taps feel hand-made. */
const COIN_TAP_JITTER: readonly number[] = [1, 1.025, 0.98, 1.015, 0.99, 1.02];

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
 * One wooden-token tap on the wooden board per authoritative step. Step i
 * lands at `(i + 1) * stepMs`, matching the coin animation's hop boundaries;
 * the final landing is slightly lower, longer and louder. Each tap is a
 * resonant filtered-noise knock (no pitched tones) whose pitch is derived
 * from the house root and token index, so houses/tokens stay distinct while
 * every step still reads as wood on wood. Fits inside the animation's settle
 * window (COIN_MOVEMENT.settleMs).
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
  // Map each house tuning root onto a warm wooden tap range (~290-450 Hz).
  const houseBase = 290 + (profile.root - 174.61) * 0.6;
  const base = houseBase + tokenIndex * 24;

  const events: GameSoundEvent[] = [];
  for (let index = 0; index < count; index += 1) {
    const accent = index === count - 1;
    const at = ((index + 1) * stepMs) / 1000;
    const jitter = COIN_TAP_JITTER[index % COIN_TAP_JITTER.length];
    // The final press sits a touch lower and fuller, like a piece set down flat.
    const bodyCenter = Math.round(base * jitter * (accent ? 0.94 : 1));

    events.push(
      // Rounded wooden body of the piece meeting the board.
      noise(
        at,
        bodyCenter,
        accent ? 0.075 : 0.05,
        "bandpass",
        accent ? 0.078 : 0.055,
        { q: 3.2 },
      ),
      // Hollow woody knock an octave above for the crisp "tok".
      noise(
        at,
        Math.round(bodyCenter * 2.05),
        accent ? 0.055 : 0.038,
        "bandpass",
        accent ? 0.062 : 0.042,
        { q: 3.9 },
      ),
      // Soft contact transient so each hop has a clear attack.
      noise(
        at,
        Math.round(bodyCenter * 3.9),
        accent ? 0.028 : 0.02,
        "bandpass",
        accent ? 0.026 : 0.018,
        { q: 2.2 },
      ),
    );
  }
  return events;
}
