import { useMemo } from "react";
import { prefersReducedMotion } from "@/animations/shared/animationUtils";
import {
  detectCoinQualityTier,
  resolveCoinQualitySettings,
  type CoinQualitySettings,
} from "../quality/coinQuality";

/**
 * Resolve the presentational quality tier + reduced-motion state once per
 * mount. Detection reads only device hints / an explicit override, so it has
 * no gameplay side effects and stays stable for the lifetime of the scene.
 */
export function useCoinQuality(): CoinQualitySettings {
  return useMemo(
    () => resolveCoinQualitySettings(detectCoinQualityTier(), prefersReducedMotion()),
    [],
  );
}
