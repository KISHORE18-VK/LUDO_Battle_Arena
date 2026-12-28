/* Registry mapping each house's miniature model id to its pure generator. */

import type { MiniatureModelId } from "@/animations/coins/environment/houseMiniatureTypes";
import type { MiniatureDimensions } from "@/animations/coins/environment/houseMiniatureTypes";
import type { MiniaturePart } from "@/animations/coins/environment/houseMiniatureTypes";
import { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { addBiomeGround } from "@/animations/coins/environment/biomeTerrain";
import type { HouseBiomeLayout } from "@/animations/coins/environment/houseMiniatureTypes";
import { populateBiome } from "./biomes";
import { buildArcanum } from "./arcanum";
import { buildDrakonis } from "./drakonis";
import { buildEldergrove } from "./eldergrove";
import { buildIronclad } from "./ironclad";
import { buildNorthwolf } from "./northwolf";
import { buildValkyrie } from "./valkyrie";
import type { MiniatureGenerator } from "./generatorTypes";

export const MINIATURE_GENERATORS: Readonly<Record<MiniatureModelId, MiniatureGenerator>> = {
  valkyrie: buildValkyrie,
  drakonis: buildDrakonis,
  northwolf: buildNorthwolf,
  eldergrove: buildEldergrove,
  arcanum: buildArcanum,
  ironclad: buildIronclad,
};

/**
 * Build the merged, material-keyed geometry parts for one model. When a biome
 * layout is supplied, the full-polygon themed ground mesh and the house's
 * biome props are added around the centrepiece.
 */
export function buildMiniatureParts(
  model: MiniatureModelId,
  dims: MiniatureDimensions,
  biomeLayout?: HouseBiomeLayout,
): MiniaturePart[] {
  const generator = MINIATURE_GENERATORS[model];
  if (!generator) throw new Error(`Unknown miniature model: ${String(model)}`);
  const builder = new MiniBuilder(model.length * 97 + 13);
  generator(builder, dims);
  if (biomeLayout) {
    addBiomeGround(builder, biomeLayout);
    populateBiome(model, builder, dims, biomeLayout);
  }
  return builder.build();
}
