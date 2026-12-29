import { describe, expect, it } from "vitest";
import {
  HOUSE_FLASH_DURATION_MS,
  beaconPulseSpeed,
  beaconRestBrightness,
  flashIntensity,
  flashProgress,
} from "@/animations/coins/environment/houseActivity";

describe("flashProgress", () => {
  it("clamps to [0, 1] and is monotonic across the flash window", () => {
    expect(flashProgress(-10)).toBe(0);
    expect(flashProgress(0)).toBe(0);
    expect(flashProgress(HOUSE_FLASH_DURATION_MS)).toBe(1);
    expect(flashProgress(HOUSE_FLASH_DURATION_MS * 2)).toBe(1);
    let previous = 0;
    for (let ms = 0; ms <= HOUSE_FLASH_DURATION_MS; ms += 50) {
      const progress = flashProgress(ms);
      expect(progress).toBeGreaterThanOrEqual(previous);
      previous = progress;
    }
  });
});

describe("flashIntensity", () => {
  it("attacks quickly, decays to zero by the end of the flash, and never leaves [0, 1]", () => {
    expect(flashIntensity(0)).toBeCloseTo(0, 5);
    const peak = flashIntensity(120);
    expect(peak).toBeGreaterThan(0.8);
    expect(flashIntensity(HOUSE_FLASH_DURATION_MS)).toBe(0);
    expect(flashIntensity(HOUSE_FLASH_DURATION_MS + 500)).toBe(0);
    for (let ms = 0; ms <= HOUSE_FLASH_DURATION_MS + 200; ms += 37) {
      const intensity = flashIntensity(ms);
      expect(intensity).toBeGreaterThanOrEqual(0);
      expect(intensity).toBeLessThanOrEqual(1);
    }
  });

  it("decays monotonically after the attack phase", () => {
    let previous = flashIntensity(150);
    for (let ms = 200; ms <= HOUSE_FLASH_DURATION_MS; ms += 50) {
      const intensity = flashIntensity(ms);
      expect(intensity).toBeLessThanOrEqual(previous + 1e-9);
      previous = intensity;
    }
  });
});

describe("turn-state multipliers", () => {
  it("boosts pulse speed and rest brightness only on the active house's turn", () => {
    expect(beaconPulseSpeed(false)).toBe(1);
    expect(beaconPulseSpeed(true)).toBeGreaterThan(1);
    expect(beaconRestBrightness(false)).toBe(1);
    expect(beaconRestBrightness(true)).toBeGreaterThan(1);
  });
});
