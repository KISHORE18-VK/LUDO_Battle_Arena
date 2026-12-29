/* Per-house ambient atmosphere for the miniature dioramas: drifting blossoms,
 * rising embers, falling snow, Valkyrie's rainbow and similar effects.
 *
 * Pure data + deterministic particle math, so every rule here is unit-testable
 * without WebGL. The React layer (HouseAmbientEffects3D) only uploads the
 * positions and colours computed here each frame. */

import type { HouseId } from "@/types";
import type { HouseBiomeLayout, MiniatureDimensions, MiniatureLocalPoint } from "./houseMiniatureTypes";

export type AmbientMotion = "fall" | "rise" | "orbit" | "twinkle";
export type AmbientSprite = "dot" | "petal" | "flake" | "star";
export type AmbientBlending = "normal" | "additive";

export interface AmbientEmitterSpec {
  readonly motion: AmbientMotion;
  readonly sprite: AmbientSprite;
  readonly blending: AmbientBlending;
  readonly count: number;
  /** Particle size as a fraction of the miniature's width. */
  readonly size: number;
  /** Colours picked per particle, cycled deterministically. */
  readonly colors: readonly string[];
  /** Fall/rise: cycles per second. Orbit: radians per second. Twinkle: pulses per second. */
  readonly speed: number;
  /** Fall/rise: sideways sway as a fraction of width. Orbit: radius as a fraction of width. */
  readonly amplitude: number;
}

export interface HouseAmbientSpec {
  readonly houseId: HouseId;
  readonly label: string;
  readonly emitters: readonly AmbientEmitterSpec[];
  /** Concentric rainbow arcs anchored over the wedge (Valkyrie only). */
  readonly rainbow?: readonly string[];
}

/** Seeded per-particle state, fixed for the lifetime of a house miniature. */
export interface AmbientParticleSeed {
  readonly x: number;
  readonly z: number;
  /** Start phase in [0, 1). Doubles as the vertical offset for fall/rise. */
  readonly phase: number;
  readonly colorIndex: number;
}

export const AMBIENT_EFFECTS: Readonly<Record<HouseId, HouseAmbientSpec>> = {
  ELDERGROVE: {
    houseId: "ELDERGROVE",
    label: "Cherry blossom drift and fireflies",
    emitters: [
      {
        motion: "fall", sprite: "petal", blending: "normal", count: 26, size: 0.09,
        colors: ["#f7b6c8", "#ffd1dc", "#f2a0b8", "#ffe3ec"], speed: 0.045, amplitude: 0.07,
      },
      {
        motion: "twinkle", sprite: "dot", blending: "additive", count: 9, size: 0.075,
        colors: ["#ffe49a", "#d7ff8a"], speed: 0.55, amplitude: 0,
      },
    ],
  },
  VALKYRIE: {
    houseId: "VALKYRIE",
    label: "Rainbow arc and golden sky sparkles",
    rainbow: ["#ff5f6d", "#ffa94d", "#ffe066", "#8ce99a", "#4dabf7", "#748ffc", "#da77f2"],
    emitters: [
      {
        motion: "twinkle", sprite: "star", blending: "additive", count: 16, size: 0.11,
        colors: ["#fff1c4", "#ffe08a", "#ffffff"], speed: 0.85, amplitude: 0,
      },
    ],
  },
  NORTHWOLF: {
    houseId: "NORTHWOLF",
    label: "Falling snow and icy glints",
    emitters: [
      {
        motion: "fall", sprite: "flake", blending: "normal", count: 30, size: 0.08,
        colors: ["#ffffff", "#e3f4ff", "#cfeaff"], speed: 0.065, amplitude: 0.05,
      },
      {
        motion: "twinkle", sprite: "star", blending: "additive", count: 7, size: 0.095,
        colors: ["#9ceaff", "#c9f4ff"], speed: 1.0, amplitude: 0,
      },
    ],
  },
  DRAKONIS: {
    houseId: "DRAKONIS",
    label: "Rising embers and drifting ash",
    emitters: [
      {
        motion: "rise", sprite: "dot", blending: "additive", count: 28, size: 0.07,
        colors: ["#ff8a2a", "#ffd166", "#ff5a14"], speed: 0.1, amplitude: 0.035,
      },
      {
        motion: "fall", sprite: "dot", blending: "normal", count: 10, size: 0.05,
        colors: ["#8a8583", "#5c5552"], speed: 0.035, amplitude: 0.04,
      },
    ],
  },
  ARCANUM: {
    houseId: "ARCANUM",
    label: "Orbiting arcane motes and star dust",
    emitters: [
      {
        motion: "orbit", sprite: "dot", blending: "additive", count: 14, size: 0.075,
        colors: ["#b48cff", "#7ad8ff", "#ff7bd5"], speed: 0.3, amplitude: 0.3,
      },
      {
        motion: "twinkle", sprite: "star", blending: "additive", count: 12, size: 0.085,
        colors: ["#e7dcff", "#9fe9ff"], speed: 0.75, amplitude: 0,
      },
    ],
  },
  IRONCLAD: {
    houseId: "IRONCLAD",
    label: "Rising sea bubbles and spray glints",
    emitters: [
      {
        motion: "rise", sprite: "dot", blending: "normal", count: 56, size: 0.026,
        colors: ["#d7f5ff", "#a6e3ff", "#ffffff"], speed: 0.09, amplitude: 0.02,
      },
      {
        motion: "twinkle", sprite: "star", blending: "additive", count: 16, size: 0.035,
        colors: ["#e0faff", "#7fd4ff"], speed: 1.0, amplitude: 0,
      },
    ],
  },
};

/** Deterministic LCG in [0, 1), so the same house always looks the same. */
export function createAmbientRandom(seed: number): () => number {
  let state = Math.max(1, Math.floor(seed) % 2147483647);
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Even-odd point-in-polygon test in the local ground plane. */
export function isPointInPolygon(
  x: number,
  z: number,
  polygon: readonly MiniatureLocalPoint[],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses = a.z > z !== b.z > z;
    if (crosses && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** Centroid of the wedge's vertices, used to anchor the rainbow. */
export function polygonCentroid(polygon: readonly MiniatureLocalPoint[]): MiniatureLocalPoint {
  const sum = polygon.reduce((acc, point) => ({ x: acc.x + point.x, z: acc.z + point.z }), { x: 0, z: 0 });
  const count = Math.max(polygon.length, 1);
  return { x: sum.x / count, z: sum.z / count };
}

/**
 * Seeds particle start positions inside the house wedge. Orbit emitters seed
 * their orbit centre inside the wedge, so the whole swarm stays on the house.
 */
export function seedEmitterParticles(
  emitter: AmbientEmitterSpec,
  layout: HouseBiomeLayout,
  randomSeed: number,
): AmbientParticleSeed[] {
  const random = createAmbientRandom(randomSeed);
  const polygon = layout.polygon;
  const xs = polygon.map((point) => point.x);
  const zs = polygon.map((point) => point.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const seeds: AmbientParticleSeed[] = [];
  let attempts = 0;
  while (seeds.length < emitter.count && attempts < emitter.count * 40) {
    attempts += 1;
    const x = minX + random() * (maxX - minX);
    const z = minZ + random() * (maxZ - minZ);
    if (!isPointInPolygon(x, z, polygon)) continue;
    seeds.push({
      x,
      z,
      phase: random(),
      colorIndex: seeds.length % Math.max(emitter.colors.length, 1),
    });
  }
  return seeds;
}

/**
 * Position of one particle at time `t` (seconds). Pure: no hidden state, so a
 * frozen `t` (reduced motion) yields a stable still frame.
 */
export function particlePosition(
  emitter: AmbientEmitterSpec,
  seed: AmbientParticleSeed,
  t: number,
  dims: MiniatureDimensions,
): readonly [number, number, number] {
  const height = dims.height * 0.9;
  const width = dims.width;
  const TWO_PI = Math.PI * 2;
  switch (emitter.motion) {
    case "fall": {
      const progress = wrap01(seed.phase + t * emitter.speed);
      const sway = Math.sin(t * emitter.speed * TWO_PI * 3 + seed.phase * TWO_PI) * emitter.amplitude * width;
      return [seed.x + sway, height * (1 - progress), seed.z];
    }
    case "rise": {
      const progress = wrap01(seed.phase + t * emitter.speed);
      const sway = Math.sin(t * emitter.speed * TWO_PI * 2 + seed.phase * TWO_PI) * emitter.amplitude * width;
      return [seed.x + sway, height * progress, seed.z];
    }
    case "orbit": {
      const angle = seed.phase * TWO_PI + t * emitter.speed;
      const radius = emitter.amplitude * width;
      const bob = Math.sin(t * 0.9 + seed.phase * TWO_PI) * height * 0.08;
      return [
        seed.x + Math.cos(angle) * radius,
        height * 0.45 + bob + seed.phase * height * 0.3,
        seed.z + Math.sin(angle) * radius,
      ];
    }
    case "twinkle":
      return [seed.x, height * (0.2 + seed.phase * 0.7), seed.z];
  }
}

/** Brightness in [0, 1] for twinkling and orbiting motes; 1 for everything else. */
export function particleBrightness(emitter: AmbientEmitterSpec, seed: AmbientParticleSeed, t: number): number {
  if (emitter.motion !== "twinkle") return 1;
  const wave = Math.sin(t * emitter.speed * Math.PI * 2 + seed.phase * Math.PI * 2);
  return 0.15 + 0.85 * Math.max(0, wave);
}

/** Rainbow arc opacity shimmer in [0.35, 0.6]. */
export function rainbowOpacity(t: number): number {
  return 0.475 + 0.125 * Math.sin(t * 0.8);
}

function wrap01(value: number): number {
  return value - Math.floor(value);
}
