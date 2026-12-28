/* Shared context + tiny geometry helpers for the six biome prop generators. */

import { Shape } from "three";
import type { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { BiomeSitePlanner } from "@/animations/coins/environment/biomeTerrain";
import type {
  HouseBiomeLayout,
  MiniatureDimensions,
} from "@/animations/coins/environment/houseMiniatureTypes";

export type BiomeGenerator = (
  b: MiniBuilder,
  dims: MiniatureDimensions,
  layout: HouseBiomeLayout,
) => void;

export interface BiomeKit {
  readonly b: MiniBuilder;
  readonly dims: MiniatureDimensions;
  readonly layout: HouseBiomeLayout;
  readonly W: number;
  readonly D: number;
  readonly H: number;
  readonly U: number;
  readonly planner: BiomeSitePlanner;
}

export function createBiomeKit(
  b: MiniBuilder,
  dims: MiniatureDimensions,
  layout: HouseBiomeLayout,
): BiomeKit {
  return {
    b,
    dims,
    layout,
    W: dims.width,
    D: dims.depth,
    H: dims.height,
    U: dims.unit,
    planner: new BiomeSitePlanner(layout, dims, () => b.rand()),
  };
}

/** Simple triangular sail / blade shape in the local XY plane. */
export function sailShape(width: number, height: number): Shape {
  const shape = new Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.quadraticCurveTo(width * 0.42, height * 0.55, width * 0.08, height);
  shape.lineTo(-width * 0.46, height * 0.94);
  shape.closePath();
  return shape;
}

/** Four-pointed star / compass rose in the local XY plane. */
export function starShape(radius: number): Shape {
  const shape = new Shape();
  const inner = radius * 0.42;
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2 - Math.PI / 2;
    const r = index % 2 === 0 ? radius : inner;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}
