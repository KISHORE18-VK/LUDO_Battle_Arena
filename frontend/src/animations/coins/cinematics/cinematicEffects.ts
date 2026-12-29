/* Deterministic CSS-particle recipes and palette style variables.
 * Everything is derived from event sequence numbers via `seededFraction`, so
 * two clients watching the same event render identical effects. */

import type { CSSProperties } from "react";
import { seededFraction } from "../../shared/animationUtils";
import type {
  HouseCinematicIdentity,
  ParticleKind,
} from "./houseCinematicIdentity";
import type { BoardPercentPoint } from "./cinematicAnchors";

export function hexToRgbTriplet(hex: string): string {
  const clean = (hex || "").replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((char) => char + char)
          .join("")
      : clean;
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return "255, 255, 255";
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
}

/** CSS custom properties consumed by `.cinematic-layer` descendant styles. */
export function houseStyleVars(
  house: HouseCinematicIdentity,
  victimHouse: HouseCinematicIdentity = house,
): CSSProperties {
  return {
    "--cine-primary": house.palette.primary,
    "--cine-primary-rgb": hexToRgbTriplet(house.palette.primary),
    "--cine-secondary": house.palette.secondary,
    "--cine-secondary-rgb": hexToRgbTriplet(house.palette.secondary),
    "--cine-glow": house.palette.glow,
    "--cine-glow-rgb": hexToRgbTriplet(house.palette.glow),
    "--cine-ink": house.palette.ink,
    "--cine-accent": house.palette.accent,
    "--cine-accent-rgb": hexToRgbTriplet(house.palette.accent),
    "--cine-victim": victimHouse.palette.primary,
    "--cine-victim-rgb": hexToRgbTriplet(victimHouse.palette.primary),
    "--cine-victim-glow": victimHouse.palette.glow,
    "--cine-victim-glow-rgb": hexToRgbTriplet(victimHouse.palette.glow),
    "--cine-victim-secondary": victimHouse.palette.secondary,
    "--cine-victim-accent": victimHouse.palette.accent,
    "--cine-victim-ink": victimHouse.palette.ink,
  } as CSSProperties;
}

export interface CinematicParticle {
  readonly id: string;
  readonly kind: ParticleKind;
  readonly style: CSSProperties;
}

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Particles bursting outward from the capture cell. Deterministic per
 * (event seq, index, house particle cycle).
 */
export function buildCaptureParticles(
  seq: number,
  cell: BoardPercentPoint,
  particles: readonly ParticleKind[],
  friendly: boolean,
): CinematicParticle[] {
  const count = friendly ? 12 : 18;
  const kinds = particles.length > 0 ? particles : (["spark"] as const);
  const result: CinematicParticle[] = [];
  for (let index = 0; index < count; index += 1) {
    const salted = Math.imul(seq | 0, 7919) + index * 104729;
    const r1 = seededFraction(salted, 11);
    const r2 = seededFraction(salted, 23);
    const r3 = seededFraction(salted, 37);
    const r4 = seededFraction(salted, 41);
    const r5 = seededFraction(salted, 53);
    const r6 = seededFraction(salted, 67);
    const angle = (index / count) * Math.PI * 2 + (r1 - 0.5) * 0.8;
    const distance = 12 + r2 * 34;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 6;
    const kind = kinds[index % kinds.length];
    result.push({
      id: `c-${seq}-${index}`,
      kind,
      style: {
        left: `${clampNumber(cell.left + (r3 - 0.5) * 10, 2, 98)}%`,
        top: `${clampNumber(cell.top + (r4 - 0.5) * 10, 2, 98)}%`,
        "--particle-dx": `${round(dx, 1)}cqi`,
        "--particle-dy": `${round(dy, 1)}cqi`,
        "--particle-rot": `${Math.round((r5 - 0.5) * 320)}deg`,
        "--particle-size": `${round(4 + r6 * 7, 1)}px`,
        "--particle-delay": `${round(0.34 + r5 * 0.08, 3)}`,
        "--particle-duration": `${round(0.34 + r6 * 0.14, 3)}`,
      } as CSSProperties,
    });
  }
  return result;
}

/**
 * Celebration particles drifting across the whole board. Feathers, snow,
 * petals and leaves fall from the top; embers, stars and sparks rise.
 */
export function buildVictoryParticles(
  seq: number,
  particles: readonly ParticleKind[],
  houseSlug: string,
): CinematicParticle[] {
  const kinds = particles.length > 0 ? particles : (["spark"] as const);
  const count = 26;
  const result: CinematicParticle[] = [];
  for (let index = 0; index < count; index += 1) {
    const salted = Math.imul(seq | 0, 6151) + index * 15485863;
    const r1 = seededFraction(salted, 5);
    const r2 = seededFraction(salted, 13);
    const r3 = seededFraction(salted, 29);
    const r4 = seededFraction(salted, 43);
    const r5 = seededFraction(salted, 59);
    const kind = kinds[index % kinds.length];
    result.push({
      id: `v-${houseSlug}-${seq}-${index}`,
      kind,
      style: {
        left: `${round(4 + r1 * 92, 2)}%`,
        top: `${round(r2 * 70, 2)}%`,
        "--particle-dx": `${round((r3 - 0.5) * 22, 1)}cqi`,
        "--particle-dy": `${round(-14 - r4 * 34, 1)}cqi`,
        "--particle-rot": `${Math.round((r5 - 0.5) * 420)}deg`,
        "--particle-size": `${round(5 + r4 * 8, 1)}px`,
        "--particle-delay": `${round(r3 * 0.28, 3)}`,
        "--particle-duration": `${round(0.5 + r5 * 0.36, 3)}`,
      } as CSSProperties,
    });
  }
  return result;
}
