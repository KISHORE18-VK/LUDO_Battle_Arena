/* Registry of per-house biome population generators. Each generator fills the
 * real house polygon around the centrepiece with themed terrain props while
 * respecting coin anchors, wedge bounds and the centrepiece footprint. */

import type { MiniatureModelId } from "@/animations/coins/environment/houseMiniatureTypes";
import { populateArcanumBiome } from "./arcanumBiome";
import { populateDrakonisBiome } from "./drakonisBiome";
import { populateEldergroveBiome } from "./eldergroveBiome";
import { populateIroncladBiome } from "./ironcladBiome";
import { populateNorthwolfBiome } from "./northwolfBiome";
import type { BiomeGenerator } from "./shared";
import { populateValkyrieBiome } from "./valkyrieBiome";

export const BIOME_GENERATORS: Readonly<Record<MiniatureModelId, BiomeGenerator>> = {
  valkyrie: populateValkyrieBiome,
  drakonis: populateDrakonisBiome,
  northwolf: populateNorthwolfBiome,
  eldergrove: populateEldergroveBiome,
  arcanum: populateArcanumBiome,
  ironclad: populateIroncladBiome,
};

/** Build the biome parts for a model, including the full-polygon ground. */
export function populateBiome(
  model: MiniatureModelId,
  builder: import("@/animations/coins/environment/miniatureBuilder").MiniBuilder,
  dims: import("@/animations/coins/environment/houseMiniatureTypes").MiniatureDimensions,
  layout: import("@/animations/coins/environment/houseMiniatureTypes").HouseBiomeLayout,
): void {
  const generator = BIOME_GENERATORS[model];
  if (!generator) throw new Error(`Unknown biome model: ${String(model)}`);
  generator(builder, dims, layout);
}
