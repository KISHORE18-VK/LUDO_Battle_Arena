/* Pure visual-effect math for the 3D tokens: smooth selection transitions,
 * movement facing and deterministic capture/homecoming particle bursts.
 * No React, no Three.js scene objects, no game-state decisions — every effect
 * is triggered from authoritative props and only offsets presentation. */

import { clamp, easeOutCubic, seededFraction } from "@/animations/shared/animationUtils";
import { COIN_LAYOUT } from "../constants/coinAnimationConfig";

/** Frame-rate independent exponential approach. */
export function smoothDamp(
  current: number,
  target: number,
  smoothing: number,
  deltaSeconds: number,
): number {
  if (!Number.isFinite(current)) return target;
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
  const factor = 1 - Math.exp(-Math.max(0, smoothing) * dt);
  return current + (target - current) * factor;
}

export function isNearlyEqual(a: number, b: number, epsilon = 0.001): boolean {
  return Math.abs(a - b) <= epsilon;
}

export interface SelectionVisual {
  /** 0..1 weight for the smooth selected/eligible emphasis. */
  readonly weight: number;
  /** Local model-unit hover above the pedestal. */
  readonly lift: number;
  /** Multiplicative scale boost (1 = rest). */
  readonly scale: number;
  /** Additive underglow opacity target (0..1). */
  readonly glow: number;
  /** True when the token belongs to the current legal-move set. */
  readonly eligible: boolean;
}

/**
 * Selection/eligibility presentation. Only tokens the authoritative legal
 * move list marks as `movable` (or explicitly `selected`) receive emphasis;
 * every inactive token stays at rest (weight 0).
 */
export function selectionVisual(selected: boolean, movable: boolean): SelectionVisual {
  const eligible = movable || selected;
  const weight = selected ? 1 : movable ? 0.42 : 0;
  return {
    weight,
    lift: selected ? COIN_LAYOUT.selectionLift : 0,
    scale: 1 + (selected ? COIN_LAYOUT.selectionScaleBoost : 0),
    glow: selected ? 1 : movable ? 0.35 : 0,
    eligible,
  };
}

/** Heading (radians around Y) for a movement direction in ground space. */
export function yawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (Math.abs(dx) < 1e-5 && Math.abs(dz) < 1e-5) return 0;
  return Math.atan2(dx, dz);
}

/** Shortest signed angular delta from `from` to `to`, in (-PI, PI]. */
export function shortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta <= -Math.PI) delta += Math.PI * 2;
  return delta;
}

/* --------------------------- burst particles ---------------------------- */

export type CoinBurstKind = "capture" | "homecoming";

export interface BurstParticleSeed {
  readonly angle: number;
  readonly speed: number;
  readonly lift: number;
  readonly swirl: number;
  readonly colourMix: number;
  readonly scale: number;
}

export interface BurstParticleState {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 0..1 visibility envelope. */
  readonly opacity: number;
  /** Multiplier for the particle size (1 = base). */
  readonly scale: number;
}

export const COIN_BURST_DURATION_MS: Readonly<Record<CoinBurstKind, number>> = {
  capture: 950,
  homecoming: 1500,
};

const BASE_BURST_COUNTS: Readonly<Record<CoinBurstKind, number>> = {
  capture: 20,
  homecoming: 30,
};

/** Deterministic particle count scaled by the quality tier factor. */
export function burstParticleCount(kind: CoinBurstKind, tierFactor: number): number {
  const base = BASE_BURST_COUNTS[kind];
  const factor = clamp(tierFactor, 0, 1);
  if (factor <= 0) return 0;
  return Math.max(4, Math.round(base * factor));
}

/** Deterministic per-particle seeds so tests and renders are stable. */
export function seedBurstParticles(kind: CoinBurstKind, count: number): BurstParticleSeed[] {
  const seeds: BurstParticleSeed[] = [];
  for (let index = 0; index < count; index += 1) {
    const base = kind === "capture" ? 1009 : 3001;
    const angle = seededFraction(base, index * 5) * Math.PI * 2;
    const speed = 0.25 + seededFraction(base, index * 5 + 1) * 0.5;
    const lift = 0.25 + seededFraction(base, index * 5 + 2) * 0.55;
    const swirl = (seededFraction(base, index * 5 + 3) - 0.5) * 2;
    const colourMix = seededFraction(base, index * 5 + 4);
    const scale = 0.7 + seededFraction(base + 7, index) * 0.7;
    seeds.push({ angle, speed, lift, swirl, colourMix, scale });
  }
  return seeds;
}

/**
 * Evaluate one burst particle at `elapsedMs`.
 * - capture: an impact pop outward/upward that falls back to the ground.
 * - homecoming: a graceful spiral fountain rising and fading out.
 */
export function evaluateBurstParticle(
  kind: CoinBurstKind,
  seed: BurstParticleSeed,
  elapsedMs: number,
): BurstParticleState {
  const duration = COIN_BURST_DURATION_MS[kind];
  const progress = clamp(elapsedMs / duration, 0, 1);
  if (progress >= 1) {
    return { x: 0, y: 0, z: 0, opacity: 0, scale: 0 };
  }

  const radiusBase = COIN_LAYOUT.pedestalRadius * 0.85;
  if (kind === "capture") {
    const travel = easeOutCubic(progress);
    const distance = radiusBase + seed.speed * 0.85 * travel;
    const x = Math.cos(seed.angle) * distance;
    const z = Math.sin(seed.angle) * distance;
    // Pop up quickly, then gravity pulls the spark back toward the board.
    const arc = Math.sin(Math.PI * clamp(progress * 1.15, 0, 1));
    const y = 0.06 + seed.lift * arc;
    const opacity = (1 - progress) ** 1.4;
    return { x, y, z, opacity, scale: seed.scale * (1 - progress * 0.45) };
  }

  // Homecoming: spiral around the token while rising and fading.
  const spiralAngle = seed.angle + progress * seed.swirl * 3.2;
  const radius = radiusBase + Math.sin(Math.PI * progress) * (0.25 + seed.speed * 0.5);
  const x = Math.cos(spiralAngle) * radius;
  const z = Math.sin(spiralAngle) * radius;
  const y = 0.08 + progress * (0.65 + seed.lift * 0.75);
  const envelope = Math.sin(Math.PI * progress) ** 0.65;
  return { x, y, z, opacity: envelope, scale: seed.scale * (0.75 + envelope * 0.45) };
}

/** Expanding ground-ring envelope for capture/homecoming highlights. */
export interface RingEnvelope {
  readonly scale: number;
  readonly opacity: number;
}

export function ringEnvelope(
  kind: CoinBurstKind,
  elapsedMs: number,
  baseRadius: number = COIN_LAYOUT.selectionRingOuter,
): RingEnvelope {
  const duration = COIN_BURST_DURATION_MS[kind];
  const progress = clamp(elapsedMs / duration, 0, 1);
  if (progress >= 1) return { scale: baseRadius, opacity: 0 };
  const ease = easeOutCubic(progress);
  const maxScale = kind === "capture" ? 3.4 : 4.2;
  return {
    scale: baseRadius * (1 + (maxScale - 1) * ease),
    opacity: (1 - progress) ** 1.6,
  };
}

export const CAPTURE_RETURN_DURATION_MS = 460;
export const HOMECOMING_PULSE_DURATION_MS = 1100;

/** Capture return-in drop envelope (0 at impact, 1 at rest). */
export function captureReturnOffset(elapsedMs: number): { lift: number; scale: number } {
  const duration = CAPTURE_RETURN_DURATION_MS;
  const progress = clamp(elapsedMs / duration, 0, 1);
  if (progress >= 1) return { lift: 0, scale: 1 };
  const ease = easeOutCubic(progress);
  const lift = (1 - ease) * 0.42;
  // Slight over-settle then return to rest.
  const scale = 0.86 + 0.14 * ease + Math.sin(Math.PI * progress) * 0.05;
  return { lift, scale };
}

/** Homecoming landing pulse envelope layered over the authoritative settle. */
export function homecomingPulse(elapsedMs: number): { lift: number; scale: number; glow: number } {
  const duration = HOMECOMING_PULSE_DURATION_MS;
  const progress = clamp(elapsedMs / duration, 0, 1);
  if (progress >= 1) return { lift: 0, scale: 1, glow: 0 };
  const arc = Math.sin(Math.PI * progress);
  return {
    lift: arc * 0.09,
    scale: 1 + arc * 0.05,
    glow: (1 - progress) * arc,
  };
}

/** Blend two hex colours deterministically (0 = a, 1 = b). */
export function mixHexRgb(
  a: { readonly r: number; readonly g: number; readonly b: number },
  b: { readonly r: number; readonly g: number; readonly b: number },
  amount: number,
): { r: number; g: number; b: number } {
  const t = clamp(amount, 0, 1);
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}
