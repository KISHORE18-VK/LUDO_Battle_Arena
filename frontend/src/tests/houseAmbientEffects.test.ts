import { describe, expect, it } from "vitest";
import {
  AMBIENT_EFFECTS,
  isPointInPolygon,
  particleBrightness,
  particlePosition,
  polygonCentroid,
  rainbowOpacity,
  seedEmitterParticles,
  type AmbientParticleSeed,
} from "@/animations/coins/environment/houseAmbientEffects";
import type {
  HouseBiomeLayout,
  MiniatureDimensions,
  MiniatureLocalPoint,
} from "@/animations/coins/environment/houseMiniatureTypes";
import type { HouseId } from "@/types";

const HOUSES: readonly HouseId[] = [
  "VALKYRIE",
  "DRAKONIS",
  "NORTHWOLF",
  "ELDERGROVE",
  "ARCANUM",
  "IRONCLAD",
];

const DIMS: MiniatureDimensions = { width: 10, depth: 8, height: 12, unit: 0.1 };

// L-shaped wedge: a concave polygon catches seeding bugs a square would hide.
const L_SHAPE: readonly MiniatureLocalPoint[] = [
  { x: -5, z: -4 },
  { x: 5, z: -4 },
  { x: 5, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 4 },
  { x: -5, z: 4 },
];

function layoutFor(polygon: readonly MiniatureLocalPoint[]): HouseBiomeLayout {
  return { polygon } as HouseBiomeLayout;
}

describe("house ambient effects registry", () => {
  it("defines a non-empty effect set for every house", () => {
    for (const houseId of HOUSES) {
      const spec = AMBIENT_EFFECTS[houseId];
      expect(spec.houseId).toBe(houseId);
      expect(spec.emitters.length).toBeGreaterThan(0);
      for (const emitter of spec.emitters) {
        expect(emitter.count).toBeGreaterThan(0);
        expect(emitter.colors.length).toBeGreaterThan(0);
        expect(emitter.size).toBeGreaterThan(0);
      }
    }
  });

  it("gives Valkyrie a rainbow and blossoms to Eldergrove", () => {
    expect(AMBIENT_EFFECTS.VALKYRIE.rainbow?.length).toBeGreaterThanOrEqual(5);
    expect(AMBIENT_EFFECTS.ELDERGROVE.emitters.some((e) => e.sprite === "petal")).toBe(true);
  });
});

describe("particle seeding", () => {
  it("places every particle inside the house wedge", () => {
    for (const houseId of HOUSES) {
      for (const emitter of AMBIENT_EFFECTS[houseId].emitters) {
        const seeds = seedEmitterParticles(emitter, layoutFor(L_SHAPE), 42);
        expect(seeds).toHaveLength(emitter.count);
        for (const seed of seeds) {
          expect(isPointInPolygon(seed.x, seed.z, L_SHAPE)).toBe(true);
        }
      }
    }
  });

  it("is deterministic for the same seed", () => {
    const emitter = AMBIENT_EFFECTS.ELDERGROVE.emitters[0];
    const first = seedEmitterParticles(emitter, layoutFor(L_SHAPE), 7);
    const second = seedEmitterParticles(emitter, layoutFor(L_SHAPE), 7);
    expect(second).toEqual(first);
  });
});

describe("particle motion", () => {
  const seed: AmbientParticleSeed = { x: 0, z: 0, phase: 0.25, colorIndex: 0 };

  it("keeps falling and rising particles inside the silhouette height", () => {
    for (const houseId of HOUSES) {
      for (const emitter of AMBIENT_EFFECTS[houseId].emitters) {
        for (let t = 0; t < 60; t += 0.37) {
          const [, y] = particlePosition(emitter, seed, t, DIMS);
          expect(y).toBeGreaterThanOrEqual(-1e-9);
          expect(y).toBeLessThanOrEqual(DIMS.height + 1e-9);
        }
      }
    }
  });

  it("is a pure function of time (frozen t gives a still frame)", () => {
    const emitter = AMBIENT_EFFECTS.NORTHWOLF.emitters[0];
    expect(particlePosition(emitter, seed, 0, DIMS)).toEqual(
      particlePosition(emitter, seed, 0, DIMS),
    );
  });

  it("keeps brightness within [0, 1] and rainbow opacity within its band", () => {
    for (const houseId of HOUSES) {
      for (const emitter of AMBIENT_EFFECTS[houseId].emitters) {
        for (let t = 0; t < 10; t += 0.13) {
          const brightness = particleBrightness(emitter, seed, t);
          expect(brightness).toBeGreaterThanOrEqual(0);
          expect(brightness).toBeLessThanOrEqual(1);
        }
      }
    }
    for (let t = 0; t < 20; t += 0.5) {
      const opacity = rainbowOpacity(t);
      expect(opacity).toBeGreaterThanOrEqual(0.35);
      expect(opacity).toBeLessThanOrEqual(0.6);
    }
  });
});

describe("geometry helpers", () => {
  it("detects inside and outside points for a concave polygon", () => {
    expect(isPointInPolygon(-2, -2, L_SHAPE)).toBe(true);
    expect(isPointInPolygon(3, 2, L_SHAPE)).toBe(false);
    expect(isPointInPolygon(-6, 0, L_SHAPE)).toBe(false);
  });

  it("averages polygon vertices to a centroid", () => {
    const square: readonly MiniatureLocalPoint[] = [
      { x: -1, z: -1 },
      { x: 1, z: -1 },
      { x: 1, z: 1 },
      { x: -1, z: 1 },
    ];
    expect(polygonCentroid(square)).toEqual({ x: 0, z: 0 });
  });
});
