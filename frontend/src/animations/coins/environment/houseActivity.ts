/* Play-state reactivity for the house dioramas: which house is on turn, and
 * brief capture/finish flashes. Pure types + pure timing math, so the "is the
 * flash still playing" question never depends on a running clock in tests. */

import type { HouseId } from "@/types";

export type HouseFlashKind = "capture" | "finish";

/** One instantaneous play event targeting a house's beacon. */
export interface HouseFlashEvent {
  /** Unique per event, so the same house flashing twice in a row re-triggers. */
  readonly id: string;
  readonly houseId: HouseId;
  readonly kind: HouseFlashKind;
}

/** How long a flash dominates the beacon before fading back to its resting glow. */
export const HOUSE_FLASH_DURATION_MS = 1400;

/** Fraction of {@link HOUSE_FLASH_DURATION_MS} elapsed, clamped to [0, 1]. */
export function flashProgress(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  if (elapsedMs >= HOUSE_FLASH_DURATION_MS) return 1;
  return elapsedMs / HOUSE_FLASH_DURATION_MS;
}

/**
 * Brightness multiplier for a flash in progress: a sharp attack and a long
 * decay (so the moment reads instantly, then settles), via an eased square falloff.
 */
export function flashIntensity(elapsedMs: number): number {
  const progress = flashProgress(elapsedMs);
  if (progress >= 1) return 0;
  const attack = Math.min(1, elapsedMs / 120);
  const decay = (1 - progress) ** 2;
  return attack * decay;
}

/** Beacon pulse speed multiplier: faster while it is the house's turn. */
export function beaconPulseSpeed(isActiveTurn: boolean): number {
  return isActiveTurn ? 2.4 : 1;
}

/** Beacon resting brightness multiplier: brighter while it is the house's turn. */
export function beaconRestBrightness(isActiveTurn: boolean): number {
  return isActiveTurn ? 1.35 : 1;
}

/** Monotonic wall-clock milliseconds, for timing a flash against real time
 * rather than the (demand-driven) render clock. */
export function wallNowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}
