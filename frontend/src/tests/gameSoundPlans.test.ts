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

describe("dice roll sound plan", () => {
  it("keeps every face safe and inside the dice tumble window", () => {
    for (const value of DICE_FACES) {
      const plan = diceRollSoundPlan(value);
      assertSafe(plan);
      expect(soundPlanEnd(plan)).toBeLessThanOrEqual(DICE_TIMING.totalMs / 1000);
      // Resonant wooden-noise knocks only: no pitched tones and no highpass hiss.
      expect(plan.every((event) => event.kind === "noise")).toBe(true);
      expect(plan.filter((event) => event.kind === "noise" && event.filter === "highpass"))
        .toHaveLength(0);
      // Every contact is built from low/mid wooden resonances, not plastic ticks.
      for (const event of plan) {
        if (event.kind === "noise") expect(event.freq).toBeLessThan(2500);
      }
      // One soft friction sweep plus 12 multi-layer wooden contacts.
      expect(plan[0].at).toBe(0.01);
      expect(plan).toHaveLength(40);
      expect(new Set(plan.slice(1).map((event) => event.at)).size).toBe(12);
    }
  });

  it("leaves a repeating tumble rhythm and accents the final settle", () => {
    const plan = diceRollSoundPlan(4);
    const offsets = [...new Set(plan.slice(1).map((event) => event.at))];
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(offsets).toHaveLength(12);
    for (let index = 1; index < offsets.length; index += 1) {
      expect(offsets[index]).toBeGreaterThan(offsets[index - 1]);
    }
    const finalLayer = plan.filter((event) => event.at === offsets.at(-1));
    const previousLayer = plan.filter((event) => event.at === offsets[offsets.length - 2]);
    const peak = (group: readonly GameSoundEvent[]) =>
      Math.max(...group.map((event) => event.volume));
    const longest = (group: readonly GameSoundEvent[]) =>
      Math.max(...group.map((event) => event.duration));
    // Final landing is both louder and more resonant than the dying bounce.
    expect(peak(finalLayer)).toBeGreaterThan(peak(previousLayer));
    expect(longest(finalLayer)).toBeGreaterThan(longest(previousLayer));
    // Every impact layers at least the two core woody modes.
    expect(plan.filter((event) => event.kind === "noise").length).toBeGreaterThanOrEqual(24);
  });

  it("is deterministic for a face and varies subtly between results", () => {
    expect(diceRollSoundPlan(6)).toEqual(diceRollSoundPlan(6));
    expect(diceRollSoundPlan(1)).not.toEqual(diceRollSoundPlan(6));
    expect(diceRollSoundPlan(null)).toEqual(diceRollSoundPlan(3));
  });

  it("provides a short single settle knock for reduced-motion rolls", () => {
    for (const value of DICE_FACES) {
      const plan = diceSettleSoundPlan(value);
      assertSafe(plan);
      expect(plan).toHaveLength(4);
      expect(plan.every((event) => event.kind === "noise")).toBe(true);
      expect(soundPlanEnd(plan)).toBeLessThanOrEqual(0.15);
    }
  });
});

describe("coin step sound plan", () => {
  it("schedules one wooden tap per authoritative step at hop boundaries", () => {
    const stepSeconds = COIN_MOVEMENT.stepMs / 1000;
    for (const houseId of HOUSES) {
      for (let tokenIndex = 0; tokenIndex < 4; tokenIndex += 1) {
        for (const stepCount of [1, 2, 3, 4, 5, 6]) {
          const plan = coinStepSoundPlan({ houseId, tokenIndex, stepCount });
          assertSafe(plan);
          // Wooden knocks are filtered noise only (no pitched tones/hiss).
          expect(plan.every((event) => event.kind === "noise")).toBe(true);
          expect(plan).toHaveLength(stepCount * 3);
          const offsets = [...new Set(plan.map((event) => event.at))];
          expect(offsets).toHaveLength(stepCount);
          offsets.forEach((at, index) => {
            expect(at).toBeCloseTo((index + 1) * stepSeconds, 6);
          });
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
    const offsets = [...new Set(plan.map((event) => event.at))];
    const finalAt = offsets.at(-1)!;
    const finalGroup = plan.filter((event) => event.at === finalAt);
    const finalPeak = Math.max(...finalGroup.map((event) => event.volume));
    const finalLongest = Math.max(...finalGroup.map((event) => event.duration));
    for (const at of offsets.slice(0, -1)) {
      const group = plan.filter((event) => event.at === at);
      expect(finalPeak).toBeGreaterThan(Math.max(...group.map((event) => event.volume)));
      expect(finalLongest).toBeGreaterThan(Math.max(...group.map((event) => event.duration)));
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
    expect(capped).toHaveLength(COIN_STEP_MAX_COUNT * 3);
    expect(new Set(capped.map((event) => event.at)).size).toBe(COIN_STEP_MAX_COUNT);
    assertSafe(capped);

    const fallbackTiming = coinStepSoundPlan({
      houseId: "NORTHWOLF",
      tokenIndex: -3,
      stepCount: 2,
      stepMs: 0,
    });
    assertSafe(fallbackTiming);
    expect([...new Set(fallbackTiming.map((event) => event.at))]).toEqual([
      COIN_MOVEMENT.stepMs / 1000,
      (2 * COIN_MOVEMENT.stepMs) / 1000,
    ]);
  });
});
