import { Shape } from "three";
import type { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import type { MiniatureDimensions } from "@/animations/coins/environment/houseMiniatureTypes";

export {
  archedWindow,
  crenellateLine,
  crenellateLineZ,
  crenellateRing,
  crystalShard,
  diamondMotif,
  stairs,
} from "@/animations/coins/environment/miniatureBuilder";

export type MiniatureGenerator = (b: MiniBuilder, dims: MiniatureDimensions) => void;

/** Common fractional bounds so every model stays inside its validated footprint. */
export function footprintBounds(dims: MiniatureDimensions) {
  return {
    W: dims.width,
    D: dims.depth,
    H: dims.height,
    U: dims.unit,
    EX: dims.width * 0.46,
    EZ: dims.depth * 0.46,
  };
}

/** Triangle standing in local XY (for gable roofs / pediments), centred on X. */
export function gableShape(width: number, height: number): Shape {
  const shape = new Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, height);
  shape.closePath();
  return shape;
}

/** Rounded arch silhouette standing in local XY, centred on X. */
export function archShape(width: number, height: number): Shape {
  const shape = new Shape();
  const half = width * 0.5;
  const spring = Math.max(0, height - half);
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, spring);
  shape.absarc(0, spring, half, 0, Math.PI, false);
  shape.lineTo(-half, 0);
  shape.closePath();
  return shape;
}

/** Zig-zag crenellation cutter not needed; solid wing/banner shapes are below. */
export function wingShape(span: number, height: number, feathers = 3): Shape {
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(span, height * 0.55);
  for (let index = 0; index < feathers; index += 1) {
    const t = index / feathers;
    const outerX = span * (1 - t * 0.2) - span * 0.02;
    const topY = height * (0.55 - t * 0.24);
    const notchX = span * (1 - (t + 0.72 / feathers) * 0.52);
    const notchY = height * (0.36 - t * 0.22);
    shape.lineTo(outerX, topY);
    shape.lineTo(notchX, notchY);
  }
  shape.lineTo(span * 0.18, -height * 0.2);
  shape.lineTo(0, -height * 0.12);
  shape.closePath();
  return shape;
}

export function mirroredWingShape(span: number, height: number, feathers = 3): Shape {
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-span, height * 0.55);
  for (let index = 0; index < feathers; index += 1) {
    const t = index / feathers;
    const outerX = -span * (1 - t * 0.2) + span * 0.02;
    const topY = height * (0.55 - t * 0.24);
    const notchX = -span * (1 - (t + 0.72 / feathers) * 0.52);
    const notchY = height * (0.36 - t * 0.22);
    shape.lineTo(outerX, topY);
    shape.lineTo(notchX, notchY);
  }
  shape.lineTo(-span * 0.18, -height * 0.2);
  shape.lineTo(0, -height * 0.12);
  shape.closePath();
  return shape;
}

/** Banner with a swallowtail cut, standing in local XY. */
export function bannerShape(width: number, height: number): Shape {
  const shape = new Shape();
  const half = width * 0.5;
  shape.moveTo(-half, height);
  shape.lineTo(half, height);
  shape.lineTo(half, 0);
  shape.lineTo(0, height * 0.16);
  shape.lineTo(-half, 0);
  shape.closePath();
  return shape;
}
