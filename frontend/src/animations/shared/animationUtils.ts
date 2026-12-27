/* Generic, dependency-free helpers shared by animation modules. */

import {
  LOW_END_DEVICE_PIXEL_RATIO,
  MAX_DEVICE_PIXEL_RATIO,
  REDUCED_MOTION_QUERY,
} from "./animationConstants";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

export function easeOutCubic(progress: number): number {
  const inverse = 1 - clamp(progress, 0, 1);
  return 1 - inverse * inverse * inverse;
}

export function easeOutQuart(progress: number): number {
  const inverse = 1 - clamp(progress, 0, 1);
  return 1 - inverse * inverse * inverse * inverse;
}

export function easeInOutCubic(progress: number): number {
  const t = clamp(progress, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Deterministic 0..1 fraction from integer seeds (no Math.random). */
export function seededFraction(seed: number, salt = 0): number {
  let hash = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b) >>> 0;
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

let cachedWebGLAvailability: boolean | null = null;

/**
 * Feature-detect WebGL once. Environments without a WebGL constructor (for
 * example jsdom) short-circuit before touching canvas.getContext, so the 2D
 * fallback renders cleanly without errors.
 */
export function isWebGLAvailable(): boolean {
  if (cachedWebGLAvailability !== null) return cachedWebGLAvailability;
  if (typeof window === "undefined" || typeof document === "undefined") {
    cachedWebGLAvailability = false;
    return false;
  }
  const globalWindow = window as Window & {
    WebGLRenderingContext?: unknown;
    WebGL2RenderingContext?: unknown;
  };
  if (
    typeof globalWindow.WebGLRenderingContext === "undefined" &&
    typeof globalWindow.WebGL2RenderingContext === "undefined"
  ) {
    cachedWebGLAvailability = false;
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    cachedWebGLAvailability = Boolean(context);
  } catch {
    cachedWebGLAvailability = false;
  }
  return cachedWebGLAvailability;
}

/** Adaptive DPR for low-end phones versus desktop displays. */
export function getAdaptiveDpr(): number {
  if (typeof window === "undefined") return 1;
  const devicePixelRatio = window.devicePixelRatio || 1;
  const cores =
    typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
      ? navigator.hardwareConcurrency
      : 4;
  const memory =
    typeof navigator !== "undefined" &&
    typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === "number"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory!
      : 4;
  const lowEnd = cores <= 2 || memory <= 2;
  const cap = lowEnd ? LOW_END_DEVICE_PIXEL_RATIO : MAX_DEVICE_PIXEL_RATIO;
  return Math.min(Math.max(devicePixelRatio, 1), cap);
}
