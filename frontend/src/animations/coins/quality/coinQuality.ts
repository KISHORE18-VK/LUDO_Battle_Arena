/* Device-aware visual quality tiers for the 3D character/house layer.
 *
 * Purely presentational: the tier changes material richness, shadow map size,
 * particle counts and optional effects, never board geometry, coordinates,
 * authoritative movement timings or game rules. Detection is heuristic and
 * can be overridden for debugging with `?coinQuality=low|medium|high` or the
 * localStorage key `ludo.coinQuality`.
 */

export type CoinQualityTier = "low" | "medium" | "high";

export interface CoinQualityProfile {
  readonly tier: CoinQualityTier;
  /** Scene environment (PMREM) contribution; 0 disables the env rig. */
  readonly environmentIntensity: number;
  readonly toneMappingExposure: number;
  readonly shadowMapEnabled: boolean;
  readonly shadowMapSize: number;
  /** Fraction (0..1) of configured ambient house particles to render. */
  readonly ambientParticles: number;
  readonly ambientMotion: boolean;
  /** Ambient-only render refresh rate (0 disables the ambient clock). */
  readonly ambientFps: number;
  /** Fraction (0..1) of configured capture/homecoming burst particles. */
  readonly bursts: number;
  readonly trail: boolean;
  readonly pedestalDetail: boolean;
  readonly bumpMaps: boolean;
  readonly clearcoat: boolean;
  readonly selectionGlow: boolean;
  readonly underglow: boolean;
  readonly maxDpr: number;
}

export interface CoinQualitySettings extends CoinQualityProfile {
  readonly reducedMotion: boolean;
}

const PROFILES: Readonly<Record<CoinQualityTier, CoinQualityProfile>> = {
  low: {
    tier: "low",
    environmentIntensity: 0,
    toneMappingExposure: 1,
    shadowMapEnabled: false,
    shadowMapSize: 512,
    ambientParticles: 0,
    ambientMotion: false,
    ambientFps: 0,
    bursts: 0,
    trail: false,
    pedestalDetail: false,
    bumpMaps: false,
    clearcoat: false,
    selectionGlow: false,
    underglow: false,
    maxDpr: 0.85,
  },
  medium: {
    tier: "medium",
    environmentIntensity: 0.4,
    toneMappingExposure: 1.05,
    shadowMapEnabled: true,
    shadowMapSize: 1024,
    ambientParticles: 0.45,
    ambientMotion: true,
    ambientFps: 24,
    bursts: 0.6,
    trail: true,
    pedestalDetail: true,
    bumpMaps: true,
    clearcoat: false,
    selectionGlow: true,
    underglow: true,
    maxDpr: 1,
  },
  high: {
    tier: "high",
    environmentIntensity: 0.62,
    toneMappingExposure: 1.08,
    shadowMapEnabled: true,
    shadowMapSize: 2048,
    ambientParticles: 0.85,
    ambientMotion: true,
    ambientFps: 30,
    bursts: 1,
    trail: true,
    pedestalDetail: true,
    bumpMaps: true,
    clearcoat: true,
    selectionGlow: true,
    underglow: true,
    maxDpr: 1.25,
  },
};

export const COIN_QUALITY_TIERS: readonly CoinQualityTier[] = ["low", "medium", "high"];

export function isCoinQualityTier(value: unknown): value is CoinQualityTier {
  return value === "low" || value === "medium" || value === "high";
}

export interface QualityEnvironment {
  readonly cores?: number;
  readonly memory?: number;
  readonly override?: string | null;
}

function readOverride(): string | null {
  try {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const query = params.get("coinQuality");
      if (query) return query;
      const stored = window.localStorage?.getItem("ludo.coinQuality");
      if (stored) return stored;
    }
  } catch {
    // Storage / URL access can throw in sandboxed frames; fall back to heuristics.
  }
  return null;
}

/** Resolve the active visual quality tier from an explicit env or the device. */
export function detectCoinQualityTier(environment: QualityEnvironment = {}): CoinQualityTier {
  const override = environment.override !== undefined ? environment.override : readOverride();
  const normalized = typeof override === "string" ? override.trim().toLowerCase() : "";
  if (isCoinQualityTier(normalized)) return normalized;

  let cores = environment.cores;
  let memory = environment.memory;
  if (cores === undefined && typeof navigator !== "undefined") {
    cores =
      typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 4;
  }
  if (memory === undefined && typeof navigator !== "undefined") {
    const navigatorMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    memory = typeof navigatorMemory === "number" ? navigatorMemory : 4;
  }
  const resolvedCores = cores ?? 4;
  const resolvedMemory = memory ?? 4;
  if (resolvedCores <= 2 || resolvedMemory <= 2) return "low";
  // Reserve the full high-tier rig (2048 shadows, clearcoat, PMREM, dense
  // particles) for clearly capable machines. Many 4-core/4GB laptops are
  // integrated-GPU devices where medium is the smooth, still-premium choice.
  if (resolvedCores >= 8 && resolvedMemory >= 8) return "high";
  return "medium";
}

export function coinQualityProfile(tier: CoinQualityTier): CoinQualityProfile {
  return PROFILES[tier];
}

/**
 * Effective settings after applying reduced-motion. Reduced motion keeps the
 * static selection/finished affordances but removes particles, trails and
 * continuous motion so the scene stays calm and battery-friendly.
 */
export function resolveCoinQualitySettings(
  tier: CoinQualityTier,
  reducedMotion: boolean,
): CoinQualitySettings {
  const profile = PROFILES[tier];
  if (!reducedMotion) return { ...profile, reducedMotion: false };
  return {
    ...profile,
    reducedMotion: true,
    ambientParticles: 0,
    ambientMotion: false,
    ambientFps: 0,
    bursts: 0,
    trail: false,
  };
}

/** Scale an adaptive DPR by the tier's cap (never raising it, never below 0.75). */
export function capDprForQuality(adaptiveDpr: number, tier: CoinQualityTier): number {
  return Math.max(0.75, Math.min(adaptiveDpr, PROFILES[tier].maxDpr));
}
