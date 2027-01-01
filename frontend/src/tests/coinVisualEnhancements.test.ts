/* Unit coverage for the presentational premium-token / environment layer:
 * quality tier resolution, pedestal geometry bounds, selection & transition
 * helpers and deterministic capture/homecoming burst math. No gameplay rules
 * or authoritative movement timing are modified by any of these helpers. */

import { describe, expect, it } from "vitest";
import {
  COIN_LAYOUT,
  COIN_MOVEMENT,
} from "@/animations/coins/constants/coinAnimationConfig";
import {
  capDprForQuality,
  coinQualityProfile,
  detectCoinQualityTier,
  isCoinQualityTier,
  resolveCoinQualitySettings,
} from "@/animations/coins/quality/coinQuality";
import {
  CAPTURE_RETURN_DURATION_MS,
  COIN_BURST_DURATION_MS,
  HOMECOMING_PULSE_DURATION_MS,
  burstParticleCount,
  captureReturnOffset,
  evaluateBurstParticle,
  homecomingPulse,
  isNearlyEqual,
  ringEnvelope,
  seedBurstParticles,
  selectionVisual,
  shortestAngleDelta,
  smoothDamp,
  yawToward,
} from "@/animations/coins/utils/coinVisualEffects";
import {
  createPedestalGeometry,
  createPedestalMaterials,
  createPedestalTrimGeometry,
} from "@/animations/coins/components/CoinPedestal";

describe("quality tiers", () => {
  it("classifies low-end, mid-range and desktop devices deterministically", () => {
    expect(detectCoinQualityTier({ cores: 2, memory: 4, override: null })).toBe("low");
    expect(detectCoinQualityTier({ cores: 8, memory: 2, override: null })).toBe("low");
    expect(detectCoinQualityTier({ cores: 3, memory: 3, override: null })).toBe("medium");
    expect(detectCoinQualityTier({ cores: 8, memory: 8, override: null })).toBe("high");
    expect(detectCoinQualityTier({ cores: 4, memory: 4, override: null })).toBe("medium");
  });

  it("honours an explicit quality override with safe fallbacks", () => {
    expect(detectCoinQualityTier({ cores: 2, override: "HIGH" })).toBe("high");
    expect(detectCoinQualityTier({ cores: 8, override: "low" })).toBe("low");
    expect(detectCoinQualityTier({ cores: 8, memory: 8, override: "ultra" })).toBe("high");
    expect(isCoinQualityTier("medium")).toBe(true);
    expect(isCoinQualityTier("ultra")).toBe(false);
  });

  it("gates expensive effects per tier without touching gameplay constants", () => {
    const low = coinQualityProfile("low");
    const medium = coinQualityProfile("medium");
    const high = coinQualityProfile("high");
    expect(low.shadowMapEnabled).toBe(false);
    expect(low.ambientParticles).toBe(0);
    expect(low.ambientFps).toBe(0);
    expect(low.bursts).toBe(0);
    expect(low.trail).toBe(false);
    expect(medium.shadowMapEnabled).toBe(true);
    expect(medium.shadowMapSize).toBe(1024);
    expect(medium.ambientParticles).toBeGreaterThan(0);
    expect(medium.ambientParticles).toBeLessThan(high.ambientParticles);
    expect(medium.ambientFps).toBeGreaterThan(0);
    expect(high.ambientFps).toBeGreaterThanOrEqual(medium.ambientFps);
    expect(high.shadowMapSize).toBeGreaterThanOrEqual(medium.shadowMapSize);
    expect(high.environmentIntensity).toBeGreaterThan(medium.environmentIntensity);

    // Core authoritative movement timings remain untouched.
    expect(COIN_MOVEMENT.stepMs).toBe(180);
    expect(COIN_MOVEMENT.settleMs).toBe(250);
    expect(COIN_MOVEMENT.hopHeight).toBe(0.26);
  });

  it("removes particles and motion when reduced motion is requested", () => {
    const reduced = resolveCoinQualitySettings("high", true);
    expect(reduced.reducedMotion).toBe(true);
    expect(reduced.ambientParticles).toBe(0);
    expect(reduced.ambientMotion).toBe(false);
    expect(reduced.ambientFps).toBe(0);
    expect(reduced.bursts).toBe(0);
    expect(reduced.trail).toBe(false);
    // Static selection/finished affordances remain available.
    expect(reduced.selectionGlow).toBe(true);
    expect(reduced.underglow).toBe(true);
  });

  it("caps DPR per tier without raising the adaptive value", () => {
    expect(capDprForQuality(3, "low")).toBe(0.85);
    expect(capDprForQuality(0.8, "low")).toBe(0.8);
    expect(capDprForQuality(2, "medium")).toBe(1);
    expect(capDprForQuality(3, "high")).toBe(1.25);
    expect(capDprForQuality(1.1, "high")).toBe(1.1);
  });
});

describe("bevelled pedestal geometry and materials", () => {
  it("sits on the ground plane inside the pedestal footprint", () => {
    const geometry = createPedestalGeometry();
    const position = geometry.getAttribute("position");
    let minY = Infinity;
    let maxY = -Infinity;
    let maxRadius = 0;
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const y = position.getY(index);
      const z = position.getZ(index);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      maxRadius = Math.max(maxRadius, Math.hypot(x, z));
    }
    expect(minY).toBeCloseTo(0, 5);
    expect(maxY).toBeCloseTo(COIN_LAYOUT.pedestalHeight, 5);
    expect(maxRadius).toBeCloseTo(COIN_LAYOUT.pedestalRadius, 2);
    expect(COIN_LAYOUT.pedestalRadius).toBeLessThan(COIN_LAYOUT.selectionRingInner);
    geometry.dispose();

    const trim = createPedestalTrimGeometry();
    const trimPosition = trim.getAttribute("position");
    let trimMaxRadius = 0;
    for (let index = 0; index < trimPosition.count; index += 1) {
      trimMaxRadius = Math.max(
        trimMaxRadius,
        Math.hypot(trimPosition.getX(index), trimPosition.getZ(index)),
      );
    }
    expect(trimMaxRadius).toBeGreaterThan(COIN_LAYOUT.pedestalRadius * 0.9);
    trim.dispose();
  });

  it("keeps metallic finish restrained on low tier and richer on high", () => {
    const high = createPedestalMaterials("#f30e1f", resolveCoinQualitySettings("high", false));
    const low = createPedestalMaterials("#f30e1f", resolveCoinQualitySettings("low", false));
    expect(high.plinth.metalness).toBeGreaterThan(low.plinth.metalness);
    expect(high.plinth.metalness).toBeLessThan(0.6);
    expect(high.trim.metalness).toBeGreaterThan(0.5);
    expect(high.plinth.roughness).toBeLessThan(low.plinth.roughness);
    expect(high.plinth.color.getHexString()).not.toBe("");
    high.plinth.dispose();
    high.trim.dispose();
    low.plinth.dispose();
    low.trim.dispose();
  });
});

describe("selection and transition helpers", () => {
  it("emphasises only selected/eligible tokens and keeps inactive tokens calm", () => {
    const inactive = selectionVisual(false, false);
    expect(inactive).toMatchObject({ weight: 0, lift: 0, scale: 1, glow: 0, eligible: false });

    const movable = selectionVisual(false, true);
    expect(movable.eligible).toBe(true);
    expect(movable.weight).toBeGreaterThan(0);
    expect(movable.weight).toBeLessThan(1);
    expect(movable.lift).toBe(0);

    const selected = selectionVisual(true, true);
    expect(selected.weight).toBe(1);
    expect(selected.lift).toBe(COIN_LAYOUT.selectionLift);
    expect(selected.scale).toBeCloseTo(1 + COIN_LAYOUT.selectionScaleBoost, 6);
    expect(selected.glow).toBe(1);
  });

  it("damps smoothly toward targets and converges without overshoot", () => {
    expect(smoothDamp(0, 1, 10, 0)).toBe(0);
    const half = smoothDamp(0, 1, 10, 0.1);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(1);
    let value = 0;
    for (let step = 0; step < 120; step += 1) value = smoothDamp(value, 1, 10, 1 / 60);
    expect(value).toBeCloseTo(1, 3);
    expect(isNearlyEqual(value, 1, 0.001)).toBe(true);
  });

  it("computes movement facing and wraps shortest angular deltas", () => {
    expect(yawToward(0, 0, 0, 1)).toBeCloseTo(0, 8);
    expect(yawToward(0, 0, 1, 0)).toBeCloseTo(Math.PI / 2, 8);
    expect(yawToward(2, 2, 2, 2)).toBe(0);
    expect(shortestAngleDelta(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2, 8);
    expect(shortestAngleDelta(Math.PI * 2 - 0.1, 0.1)).toBeCloseTo(0.2, 8);
  });
});

describe("capture and homecoming bursts", () => {
  it("scales deterministic particle counts and seeds by tier", () => {
    expect(burstParticleCount("capture", 0)).toBe(0);
    expect(burstParticleCount("capture", 0.6)).toBeLessThan(
      burstParticleCount("capture", 1),
    );
    expect(burstParticleCount("homecoming", 1)).toBeGreaterThan(0);
    expect(seedBurstParticles("capture", 6)).toEqual(seedBurstParticles("capture", 6));
    expect(seedBurstParticles("capture", 6)).not.toEqual(
      seedBurstParticles("homecoming", 6),
    );
  });

  it("rises, falls and fades to zero within each burst duration", () => {
    const captureSeeds = seedBurstParticles("capture", 12);
    const homeSeeds = seedBurstParticles("homecoming", 12);

    for (const seed of captureSeeds) {
      const start = evaluateBurstParticle("capture", seed, 0);
      expect(start.opacity).toBeCloseTo(1, 5);
      expect(start.y).toBeGreaterThan(0);
      const mid = evaluateBurstParticle("capture", seed, COIN_BURST_DURATION_MS.capture * 0.4);
      expect(mid.y).toBeGreaterThan(0);
      expect(mid.opacity).toBeGreaterThan(0);
      expect(mid.opacity).toBeLessThan(1);
      const end = evaluateBurstParticle("capture", seed, COIN_BURST_DURATION_MS.capture);
      expect(end.opacity).toBe(0);
      expect(end.scale).toBe(0);
    }

    for (const seed of homeSeeds) {
      const start = evaluateBurstParticle("homecoming", seed, 0);
      let maxY = start.y;
      let maxOpacity = 0;
      for (let t = 0; t < COIN_BURST_DURATION_MS.homecoming; t += 50) {
        const state = evaluateBurstParticle("homecoming", seed, t);
        expect(Number.isFinite(state.x)).toBe(true);
        expect(Number.isFinite(state.z)).toBe(true);
        expect(state.y).toBeGreaterThanOrEqual(start.y);
        maxY = Math.max(maxY, state.y);
        maxOpacity = Math.max(maxOpacity, state.opacity);
      }
      expect(maxY).toBeGreaterThan(start.y);
      expect(maxOpacity).toBeGreaterThan(0.5);
      expect(evaluateBurstParticle("homecoming", seed, COIN_BURST_DURATION_MS.homecoming).opacity).toBe(0);
    }
  });

  it("expands and fades the location ring and returns offsets to rest", () => {
    const captureStart = ringEnvelope("capture", 0);
    const captureMid = ringEnvelope("capture", 300);
    expect(captureMid.scale).toBeGreaterThan(captureStart.scale);
    expect(captureMid.opacity).toBeLessThan(captureStart.opacity);
    expect(ringEnvelope("homecoming", COIN_BURST_DURATION_MS.homecoming).opacity).toBe(0);

    const returnStart = captureReturnOffset(0);
    expect(returnStart.lift).toBeGreaterThan(0);
    expect(returnStart.scale).toBeLessThan(1);
    const returnEnd = captureReturnOffset(CAPTURE_RETURN_DURATION_MS);
    expect(returnEnd).toEqual({ lift: 0, scale: 1 });

    const pulseStart = homecomingPulse(0);
    expect(pulseStart).toEqual({ lift: 0, scale: 1, glow: 0 });
    const pulseMid = homecomingPulse(HOMECOMING_PULSE_DURATION_MS * 0.5);
    expect(pulseMid.lift).toBeGreaterThan(0);
    expect(pulseMid.scale).toBeGreaterThan(1);
    const pulseEnd = homecomingPulse(HOMECOMING_PULSE_DURATION_MS);
    expect(pulseEnd).toEqual({ lift: 0, scale: 1, glow: 0 });
  });
});
