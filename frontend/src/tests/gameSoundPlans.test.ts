/* Pure sound-design tests for dice rolls and per-step coin movement (no WebAudio).
 *
 * Guards safe gain/frequency ranges, the dice lifecycle budget, exact one-tap-
 * per-authoritative-step timing for coin moves, house/token distinctness and
 * deterministic plans. */

import { describe, expect, it } from "vitest";
import {
  COIN_STEP_MAX_COUNT,
  coinStepSoundPlan,
  diceRollSoundPlan,
  diceSettleSoundPlan,
  type GameSoundEvent,
} from "@/animations/gameAudio/gameSoundPlans";
import { COIN_MOVEMENT } from "@/animations/coins/constants/coinAnimationConfig";
import {
  HOUSE_SOUND_PROFILES,
  soundPlanEnd,
  type ToneEvent,
} from "@/animations/coins/cinematics/cinematicSoundPlans";
import { DICE_TIMING, type DiceValue } from "@/animations/dice/constants/diceConfig";
import type { HouseId } from "@/types";

const HOUSES = Object.keys(HOUSE_SOUND_PROFILES) as HouseId[];
const DICE_FACES: readonly DiceValue[] = [1, 2, 3, 4, 5, 6];

function assertSafe(events: readonly GameSoundEvent[]): void {
  for (const event of events) {
    expect(Number.isFinite(event.at)).toBe(true);
    expect(event.at).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(event.duration)).toBe(true);
    expect(event.duration).toBeGreaterThan(0);
    expect(Number.isFinite(event.volume)).toBe(true);
    expect(event.volume).toBeGreaterThan(0);
    expect(event.volume).toBeLessThanOrEqual(0.2);
    expect(Number.isFinite(event.freq)).toBe(true);
    expect(event.freq).toBeGreaterThanOrEqual(20);
    expect(event.freq).toBeLessThanOrEqual(8000);
    if (event.kind === "tone" && event.slideTo !== undefined) {
      expect(event.slideTo).toBeGreaterThanOrEqual(20);
      expect(event.slideTo).toBeLessThanOrEqual(8000);
    }
    if (event.kind === "noise" && event.sweepTo !== undefined) {
      expect(event.sweepTo).toBeGreaterThanOrEqual(20);
      expect(event.sweepTo).toBeLessThanOrEqual(8000);
    }
  }
}

function tonesOf(events: readonly GameSoundEvent[]): ToneEvent[] {
  return events.filter((event): event is ToneEvent => event.kind === "tone");
}

describe("dice roll sound plan", () => {
  it("keeps every face safe and inside the dice tumble window", () => {
    for (const value of DICE_FACES) {
      const plan = diceRollSoundPlan(value);
      assertSafe(plan);
      expect(soundPlanEnd(plan)).toBeLessThanOrEqual(DICE_TIMING.totalMs / 1000);
      // One whoosh plus repeated tone+click clacks through the tumble.
      expect(plan[0].kind).toBe("noise");
      expect(plan[0].at).toBe(0);
      expect(tonesOf(plan)).toHaveLength(12);
      expect(plan.length).toBe(25);
    }
  });

  it("leaves a repeating tumble rhythm and accents the final settle", () => {
    const tones = tonesOf(diceRollSoundPlan(4));
    const offsets = tones.map((event) => event.at);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(new Set(offsets).size).toBe(12);
    for (let index = 1; index < offsets.length; index += 1) {
      expect(offsets[index]).toBeGreaterThan(offsets[index - 1]);
    }
    // Final landing is both longer and louder than the previous bounce.
    expect(tones.at(-1)!.duration).toBeGreaterThan(tones[0].duration);
    expect(tones.at(-1)!.volume).toBeGreaterThan(tones[0].volume);
  });

  it("is deterministic for a face and varies subtly between results", () => {
    expect(diceRollSoundPlan(6)).toEqual(diceRollSoundPlan(6));
    expect(diceRollSoundPlan(1)).not.toEqual(diceRollSoundPlan(6));
    expect(diceRollSoundPlan(null)).toEqual(diceRollSoundPlan(3));
  });

  it("provides a short single settle clack for reduced-motion rolls", () => {
    for (const value of DICE_FACES) {
      const plan = diceSettleSoundPlan(value);
      assertSafe(plan);
      expect(plan).toHaveLength(2);
      expect(soundPlanEnd(plan)).toBeLessThanOrEqual(0.15);
    }
  });
});

describe("coin step sound plan", () => {
  it("schedules exactly one landing tap per authoritative step at hop boundaries", () => {
    const stepSeconds = COIN_MOVEMENT.stepMs / 1000;
    for (const houseId of HOUSES) {
      for (let tokenIndex = 0; tokenIndex < 4; tokenIndex += 1) {
        for (const stepCount of [1, 2, 3, 4, 5, 6]) {
          const plan = coinStepSoundPlan({ houseId, tokenIndex, stepCount });
          assertSafe(plan);
          const tones = tonesOf(plan);
          expect(tones).toHaveLength(stepCount);
          tones.forEach((tone, index) => {
            expect(tone.at).toBeCloseTo((index + 1) * stepSeconds, 6);
          });
          // Every step also carries a crisp landing click.
          expect(plan.filter((event) => event.kind === "noise")).toHaveLength(stepCount);
          // Fits inside the move (N hops) plus its landing settle window.
          expect(soundPlanEnd(plan)).toBeLessThanOrEqual(
            stepCount * stepSeconds + COIN_MOVEMENT.settleMs / 1000,
          );
        }
      }
    }
  });

  it("accents the final landing while keeping earlier steps light", () => {
    const plan = coinStepSoundPlan({ houseId: "ELDERGROVE", tokenIndex: 1, stepCount: 4 });
    const tones = tonesOf(plan);
    const final = tones.at(-1)!;
    for (const earlier of tones.slice(0, -1)) {
      expect(final.volume).toBeGreaterThan(earlier.volume);
      expect(final.duration).toBeGreaterThan(earlier.duration);
    }
  });

  it("gives each house and each token a distinct voice", () => {
    const byHouse = HOUSES.map((houseId) =>
      JSON.stringify(coinStepSoundPlan({ houseId, tokenIndex: 0, stepCount: 3 })),
    );
    expect(new Set(byHouse).size).toBe(HOUSES.length);

    const byToken = [0, 1, 2, 3].map((tokenIndex) =>
      JSON.stringify(
        coinStepSoundPlan({ houseId: "ARCANUM", tokenIndex, stepCount: 3 }),
      ),
    );
    expect(new Set(byToken).size).toBe(4);
  });

  it("is deterministic, clamps malformed counts and handles empty moves", () => {
    const input = { houseId: "IRONCLAD", tokenIndex: 2, stepCount: 4 } as const;
    expect(coinStepSoundPlan(input)).toEqual(coinStepSoundPlan(input));
    expect(coinStepSoundPlan({ houseId: "VALKYRIE", stepCount: 0 })).toEqual([]);
    expect(coinStepSoundPlan({ houseId: "VALKYRIE", stepCount: -5 })).toEqual([]);
    expect(coinStepSoundPlan({ houseId: "VALKYRIE", stepCount: Number.NaN })).toEqual([]);

    const capped = coinStepSoundPlan({ houseId: "VALKYRIE", stepCount: 10_000 });
    expect(tonesOf(capped)).toHaveLength(COIN_STEP_MAX_COUNT);
    expect(capped).toHaveLength(COIN_STEP_MAX_COUNT * 2);
    assertSafe(capped);

    const fallbackTiming = coinStepSoundPlan({
      houseId: "NORTHWOLF",
      tokenIndex: -3,
      stepCount: 2,
      stepMs: 0,
    });
    assertSafe(fallbackTiming);
    expect(tonesOf(fallbackTiming).map((tone) => tone.at)).toEqual([
      COIN_MOVEMENT.stepMs / 1000,
      (2 * COIN_MOVEMENT.stepMs) / 1000,
    ]);
  });
});
