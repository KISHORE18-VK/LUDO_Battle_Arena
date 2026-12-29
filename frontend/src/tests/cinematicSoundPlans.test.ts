/* Sound-design plans and D&D flavour contract tests (pure, no WebAudio).
 *
 * Guards the timeline budget (plans finish inside the cinematic windows),
 * safe gain levels, house/role distinctness and full 24-character coverage. */

import { describe, expect, it } from "vitest";
import { CHARACTER_ROLES } from "@/animations/coins/characterRegistry";
import { CINEMATIC_TIMING } from "@/animations/coins/cinematics/cinematicTypes";
import {
  HOUSE_SOUND_PROFILES,
  captureSoundPlan,
  degreeFreq,
  profileFor,
  soundPlanEnd,
  victorySoundPlan,
  type SoundEvent,
} from "@/animations/coins/cinematics/cinematicSoundPlans";
import {
  CHARACTER_FLAVOUR,
  characterFlavourFor,
} from "@/animations/coins/cinematics/characterFlavour";
import type { HouseId } from "@/types";

const HOUSES = Object.keys(HOUSE_SOUND_PROFILES) as HouseId[];

function assertSafe(events: readonly SoundEvent[]): void {
  for (const event of events) {
    expect(Number.isFinite(event.at)).toBe(true);
    expect(event.at).toBeGreaterThanOrEqual(0);
    expect(event.duration).toBeGreaterThan(0);
    expect(event.volume).toBeGreaterThan(0);
    expect(event.volume).toBeLessThanOrEqual(0.2);
    if (event.kind === "tone" || event.kind === "bell") {
      expect(event.freq).toBeGreaterThanOrEqual(20);
      expect(event.freq).toBeLessThanOrEqual(8000);
    }
  }
}

describe("house sound profiles", () => {
  it("gives all six houses an ascending tuning that closes on the octave", () => {
    expect(HOUSES).toHaveLength(6);
    for (const houseId of HOUSES) {
      const profile = profileFor(houseId);
      expect(profile.root).toBeGreaterThan(100);
      expect(profile.scale[0]).toBe(1);
      expect(profile.scale[profile.scale.length - 1]).toBe(2);
      for (let index = 1; index < profile.scale.length; index += 1) {
        expect(profile.scale[index]).toBeGreaterThan(profile.scale[index - 1]);
      }
    }
  });

  it("wraps scale degrees into octaves", () => {
    const profile = profileFor("VALKYRIE");
    expect(degreeFreq(profile, 0)).toBeCloseTo(profile.root);
    expect(degreeFreq(profile, profile.scale.length)).toBeCloseTo(profile.root * 2);
    expect(degreeFreq(profile, -1)).toBeGreaterThan(0);
  });
});

describe("capture sound plans", () => {
  it("keeps every house and role plan finite, safe and inside the capture window", () => {
    for (const houseId of HOUSES) {
      for (const victimHouseId of HOUSES) {
        for (const role of CHARACTER_ROLES) {
          const plan = captureSoundPlan({ houseId, victimHouseId, role, friendly: false });
          assertSafe(plan);
          expect(soundPlanEnd(plan)).toBeLessThanOrEqual(2.0);
        }
      }
    }
  });

  it("gives each attacking house a distinct signature sound", () => {
    const signatures = HOUSES.map((houseId) =>
      JSON.stringify(captureSoundPlan({ houseId, victimHouseId: "IRONCLAD", role: "fighter", friendly: false })),
    );
    expect(new Set(signatures).size).toBe(HOUSES.length);
  });

  it("differentiates roles within a house by their impact", () => {
    const impacts = CHARACTER_ROLES.map((role) =>
      JSON.stringify(captureSoundPlan({ houseId: "DRAKONIS", victimHouseId: "NORTHWOLF", role, friendly: false })),
    );
    expect(new Set(impacts).size).toBe(CHARACTER_ROLES.length);
  });

  it("rebukes friendly fire with a low, bell-free plan that ends quickly", () => {
    const plan = captureSoundPlan({ houseId: "VALKYRIE", victimHouseId: "VALKYRIE", role: "healer", friendly: true });
    assertSafe(plan);
    expect(plan.some((event) => event.kind === "bell")).toBe(false);
    expect(soundPlanEnd(plan)).toBeLessThanOrEqual(1.0);
  });

  it("is deterministic for identical inputs", () => {
    const input = { houseId: "ARCANUM", victimHouseId: "ELDERGROVE", role: "wise", friendly: false } as const;
    expect(captureSoundPlan(input)).toEqual(captureSoundPlan(input));
  });
});

describe("victory sound plans", () => {
  it("fits the champion and podium windows for every house", () => {
    for (const houseId of HOUSES) {
      const champion = victorySoundPlan(houseId, "champion");
      const podium = victorySoundPlan(houseId, "podium");
      assertSafe(champion);
      assertSafe(podium);
      expect(soundPlanEnd(champion)).toBeLessThanOrEqual(CINEMATIC_TIMING.victoryMs / 1000);
      expect(soundPlanEnd(podium)).toBeLessThanOrEqual(CINEMATIC_TIMING.podiumMs / 1000);
    }
  });

  it("gives every house a distinct fanfare and a richer champion plan than a podium salute", () => {
    const fanfares = HOUSES.map((houseId) => JSON.stringify(victorySoundPlan(houseId, "champion")));
    expect(new Set(fanfares).size).toBe(HOUSES.length);
    for (const houseId of HOUSES) {
      expect(victorySoundPlan(houseId, "champion").length).toBeGreaterThan(
        victorySoundPlan(houseId, "podium").length,
      );
    }
  });
});

describe("D&D character flavour", () => {
  it("covers all 24 characters with complete, unique entries", () => {
    const entries: string[] = [];
    for (const houseId of HOUSES) {
      for (const role of CHARACTER_ROLES) {
        const flavour = characterFlavourFor(houseId, role);
        expect(flavour).toBe(CHARACTER_FLAVOUR[houseId][role]);
        for (const field of Object.values(flavour)) {
          expect(field.trim().length).toBeGreaterThan(0);
        }
        entries.push(flavour.passiveName);
      }
    }
    expect(entries).toHaveLength(24);
    expect(new Set(entries).size).toBe(24);
  });

  it("falls back safely for unknown houses", () => {
    const flavour = characterFlavourFor("NOPE" as HouseId, "wise");
    expect(flavour.className.length).toBeGreaterThan(0);
  });
});
