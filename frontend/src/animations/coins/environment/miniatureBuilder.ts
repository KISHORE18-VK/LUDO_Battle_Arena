/* Procedural miniature geometry kit.
 *
 * Every house diorama is assembled as a small number of merged BufferGeometry
 * groups (one per material) instead of hundreds of separate meshes. This keeps
 * the draw-call count per house tiny while still allowing rich, individually
 * placed architectural detail. All builders are pure and deterministic. */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MiniaturePart } from "./houseMiniatureTypes";

export type Vec3 = readonly [number, number, number];

export interface Placement {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

interface BaseOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  color?: string;
}

interface ScaleOptions extends BaseOptions {
  sx?: number;
  sy?: number;
  sz?: number;
}

const KEEP_ATTRIBUTES = new Set(["position", "normal", "uv", "color"]);

export class MiniBuilder {
  private readonly groups = new Map<string, BufferGeometry[]>();
  private seed: number;

  constructor(seed = 1) {
    this.seed = (Math.floor(seed) % 2147483646) + 1 || 1;
  }

  /** Deterministic 0..1 pseudo-random (stable across renders). */
  rand(): number {
    this.seed = (this.seed * 48271) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.rand();
  }

  pick<T>(values: readonly T[]): T {
    return values[Math.floor(this.rand() * values.length) % values.length];
  }

  add(key: string, geometry: BufferGeometry, placement: Placement = {}, color?: string): this {
    const matrix = new Matrix4().compose(
      new Vector3(placement.x ?? 0, placement.y ?? 0, placement.z ?? 0),
      new Quaternion().setFromEuler(new Euler(placement.rx ?? 0, placement.ry ?? 0, placement.rz ?? 0, "YXZ")),
      new Vector3(placement.sx ?? 1, placement.sy ?? 1, placement.sz ?? 1),
    );
    geometry.applyMatrix4(matrix);
    if (color) this.paint(geometry, color);
    const bucket = this.groups.get(key);
    if (bucket) bucket.push(geometry);
    else this.groups.set(key, [geometry]);
    return this;
  }

  private paint(geometry: BufferGeometry, color: string): void {
    const position = geometry.getAttribute("position");
    const rgb = new Color(color);
    const colors = new Float32Array(position.count * 3);
    for (let index = 0; index < position.count; index += 1) {
      const jitter = 0.94 + this.rand() * 0.12;
      colors[index * 3] = rgb.r * jitter;
      colors[index * 3 + 1] = rgb.g * jitter;
      colors[index * 3 + 2] = rgb.b * jitter;
    }
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
  }

  /** Box centred at (x, y, z) where y is the box CENTRE. */
  boxCenter(
    key: string,
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    options: BaseOptions = {},
  ): this {
    return this.add(key, new BoxGeometry(width, height, depth), { ...options, x, y, z });
  }

  /** Box standing on yBase (y is the bottom face). */
  box(
    key: string,
    width: number,
    height: number,
    depth: number,
    x: number,
    yBase: number,
    z: number,
    options: BaseOptions = {},
  ): this {
    return this.add(key, new BoxGeometry(width, height, depth), {
      ...options,
      x,
      y: yBase + height * 0.5,
      z,
    });
  }

  /** Cylinder/cone frustum standing on yBase. */
  cyl(
    key: string,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    segments: number,
    x: number,
    yBase: number,
    z: number,
    options: ScaleOptions = {},
  ): this {
    return this.add(key, new CylinderGeometry(radiusTop, radiusBottom, height, segments), {
      ...options,
      x,
      y: yBase + height * 0.5,
      z,
    });
  }

  /** Cone standing on yBase. */
  cone(
    key: string,
    radius: number,
    height: number,
    segments: number,
    x: number,
    yBase: number,
    z: number,
    options: BaseOptions = {},
  ): this {
    return this.cyl(key, 0, radius, height, segments, x, yBase, z, options);
  }

  /** Sphere/ellipsoid centred at yCenter. */
  sphere(
    key: string,
    radius: number,
    x: number,
    yCenter: number,
    z: number,
    options: ScaleOptions & { segments?: number } = {},
  ): this {
    const segments = options.segments ?? 10;
    return this.add(
      key,
      new SphereGeometry(radius, segments, Math.max(6, Math.round(segments * 0.7))),
      { ...options, x, y: yCenter, z },
    );
  }

  ico(
    key: string,
    radius: number,
    x: number,
    yCenter: number,
    z: number,
    options: ScaleOptions & { detail?: number } = {},
  ): this {
    return this.add(key, new IcosahedronGeometry(radius, options.detail ?? 0), {
      ...options,
      x,
      y: yCenter,
      z,
    });
  }

  dodeca(
    key: string,
    radius: number,
    x: number,
    yCenter: number,
    z: number,
    options: ScaleOptions = {},
  ): this {
    return this.add(key, new DodecahedronGeometry(radius, 0), { ...options, x, y: yCenter, z });
  }

  octa(
    key: string,
    radius: number,
    x: number,
    yCenter: number,
    z: number,
    options: ScaleOptions = {},
  ): this {
    return this.add(key, new OctahedronGeometry(radius, 0), { ...options, x, y: yCenter, z });
  }

  tetra(
    key: string,
    radius: number,
    x: number,
    yCenter: number,
    z: number,
    options: ScaleOptions = {},
  ): this {
    return this.add(key, new TetrahedronGeometry(radius, 0), { ...options, x, y: yCenter, z });
  }

  torus(
    key: string,
    radius: number,
    tube: number,
    x: number,
    yCenter: number,
    z: number,
    options: BaseOptions & { arc?: number; radialSegments?: number; tubularSegments?: number } = {},
  ): this {
    return this.add(
      key,
      new TorusGeometry(
        radius,
        tube,
        options.radialSegments ?? 6,
        options.tubularSegments ?? 16,
        options.arc ?? Math.PI * 2,
      ),
      { ...options, x, y: yCenter, z },
    );
  }

  /** Low-poly boulder centred at yCenter. */
  rock(
    key: string,
    radius: number,
    x: number,
    yCenter: number,
    z: number,
    options: ScaleOptions & { shape?: "dodeca" | "ico" | "octa" } = {},
  ): this {
    const shape = options.shape ?? (this.rand() > 0.5 ? "dodeca" : "ico");
    const rx = options.rx ?? this.range(-0.5, 0.5);
    const ry = options.ry ?? this.range(0, Math.PI * 2);
    const rz = options.rz ?? this.range(-0.4, 0.4);
    const sx = options.sx ?? this.range(0.85, 1.25);
    const sy = options.sy ?? this.range(0.55, 0.9);
    const sz = options.sz ?? this.range(0.8, 1.2);
    if (shape === "ico") {
      return this.ico(key, radius, x, yCenter, z, { ...options, rx, ry, rz, sx, sy, sz });
    }
    if (shape === "octa") {
      return this.octa(key, radius, x, yCenter, z, { ...options, rx, ry, rz, sx, sy, sz });
    }
    return this.dodeca(key, radius, x, yCenter, z, { ...options, rx, ry, rz, sx, sy, sz });
  }

  /** Flat ground shard/flagstone lying on yBase. */
  slab(
    key: string,
    width: number,
    depth: number,
    thickness: number,
    x: number,
    yBase: number,
    z: number,
    options: ScaleOptions = {},
  ): this {
    return this.add(key, new BoxGeometry(width, thickness, depth), {
      ...options,
      x,
      y: yBase + thickness * 0.5,
      z,
    });
  }

  /** Extrude a 2D shape (local XY, y>=0) along Z, centred on z. */
  extrude(
    key: string,
    shape: Shape,
    depth: number,
    x: number,
    yBase: number,
    z: number,
    options: BaseOptions & { bevel?: number; curveSegments?: number } = {},
  ): this {
    const bevel = options.bevel ?? 0;
    const geometry = new ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSegments: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: options.curveSegments ?? 8,
    });
    geometry.translate(0, 0, -depth * 0.5);
    return this.add(key, geometry, { ...options, x, y: yBase, z });
  }

  /** Lathe a profile of [radius, height] points around Y. */
  lathe(
    key: string,
    profile: readonly (readonly [number, number])[],
    segments: number,
    x: number,
    yBase: number,
    z: number,
    options: ScaleOptions = {},
  ): this {
    const points = profile.map(([radius, height]) => new Vector2(radius, height));
    return this.add(key, new LatheGeometry(points, segments), { ...options, x, y: yBase, z });
  }

  /** Tube along a smooth curve through world-space local points. */
  tube(
    key: string,
    points: readonly Vec3[],
    radius: number,
    x: number,
    yBase: number,
    z: number,
    options: BaseOptions & { segments?: number; radialSegments?: number } = {},
  ): this {
    const curve = new CatmullRomCurve3(points.map(([px, py, pz]) => new Vector3(px, py, pz)));
    const geometry = new TubeGeometry(
      curve,
      options.segments ?? 10,
      radius,
      options.radialSegments ?? 5,
      false,
    );
    return this.add(key, geometry, { ...options, x, y: yBase, z });
  }

  /** Thin double-sided plane (banner, sail, wing membrane, waterfall sheet). */
  plane(
    key: string,
    width: number,
    height: number,
    x: number,
    yCenter: number,
    z: number,
    options: BaseOptions & { double?: boolean } = {},
  ): this {
    return this.add(key, new PlaneGeometry(width, height), { ...options, x, y: yCenter, z });
  }

  /** Build merged geometry per material key. Raw parts are disposed. */
  build(): MiniaturePart[] {
    const parts: MiniaturePart[] = [];
    for (const [key, list] of this.groups) {
      if (list.length === 0) continue;
      const normalized: BufferGeometry[] = [];
      for (const geometry of list) {
        const source = geometry.index ? geometry.toNonIndexed() : geometry;
        if (source !== geometry) geometry.dispose();
        for (const name of Object.keys(source.attributes)) {
          if (!KEEP_ATTRIBUTES.has(name)) source.deleteAttribute(name);
        }
        if (!source.getAttribute("normal")) source.computeVertexNormals();
        if (!source.getAttribute("uv")) {
          const count = source.getAttribute("position").count;
          source.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
        }
        if (!source.getAttribute("color")) {
          const count = source.getAttribute("position").count;
          const white = new Float32Array(count * 3).fill(1);
          source.setAttribute("color", new BufferAttribute(white, 3));
        }
        normalized.push(source);
      }
      const merged = normalized.length === 1 ? normalized[0] : mergeGeometries(normalized, false);
      if (merged) {
        if (merged !== normalized[0]) normalized.forEach((geometry) => geometry.dispose());
        merged.computeBoundingSphere();
        parts.push({ key, geometry: merged });
      } else {
        normalized.forEach((geometry) => geometry.dispose());
      }
    }
    this.groups.clear();
    return parts;
  }
}

/* ------------------------- shared decorative helpers ------------------------ */

/** Ring of crenellation blocks around a circular tower top. */
export function crenellateRing(
  b: MiniBuilder,
  key: string,
  x: number,
  yBase: number,
  z: number,
  radius: number,
  blockWidth: number,
  blockHeight: number,
  count: number,
  color?: string,
): void {
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    b.box(
      key,
      blockWidth,
      blockHeight,
      blockWidth,
      x + Math.cos(angle) * radius,
      yBase,
      z + Math.sin(angle) * radius,
      { ry: -angle, color },
    );
  }
}

/**
 * Row of crenellation blocks along a straight parapet running along X.
 * `centerX` is the middle of the row.
 */
export function crenellateLine(
  b: MiniBuilder,
  key: string,
  centerX: number,
  yBase: number,
  z: number,
  length: number,
  blockWidth: number,
  blockHeight: number,
  blockDepth: number,
  count: number,
  color?: string,
): void {
  for (let index = 0; index < count; index += 1) {
    const t = count === 1 ? 0.5 : index / (count - 1);
    b.box(key, blockWidth, blockHeight, blockDepth, centerX + (t - 0.5) * length, yBase, z, { color });
  }
}

/** Same as crenellateLine but running along Z (`centerZ` is the middle). */
export function crenellateLineZ(
  b: MiniBuilder,
  key: string,
  x: number,
  yBase: number,
  centerZ: number,
  length: number,
  blockWidth: number,
  blockHeight: number,
  blockDepth: number,
  count: number,
  color?: string,
): void {
  for (let index = 0; index < count; index += 1) {
    const t = count === 1 ? 0.5 : index / (count - 1);
    b.box(key, blockWidth, blockHeight, blockDepth, x, yBase, centerZ + (t - 0.5) * length, { color });
  }
}

/** Stepped staircase descending toward +Z from a doorway. */
export function stairs(
  b: MiniBuilder,
  key: string,
  x: number,
  topY: number,
  zStart: number,
  width: number,
  stepCount: number,
  stepDepth: number,
  stepRise: number,
  color?: string,
): void {
  for (let step = 0; step < stepCount; step += 1) {
    const height = topY - step * stepRise;
    if (height <= 0) break;
    b.box(key, width * (1 + step * 0.05), stepRise, stepDepth, x, height - stepRise, zStart + step * stepDepth, {
      color,
    });
  }
}

/** Four-pointed star / diamond relief used for motifs and windows. */
export function diamondMotif(
  b: MiniBuilder,
  key: string,
  size: number,
  x: number,
  y: number,
  z: number,
  rotationZ = Math.PI / 4,
  depthScale = 0.35,
): void {
  b.box(key, size, size, size * depthScale, x, y, z, { rz: rotationZ });
}

/** Simple arched window (dark recess + glowing pane) on a facade facing +Z. */
export function archedWindow(
  b: MiniBuilder,
  frameKey: string,
  glowKey: string,
  width: number,
  height: number,
  x: number,
  yBase: number,
  z: number,
  frameColor?: string,
): void {
  const inset = width * 0.2;
  b.box(frameKey, width, height * 0.72, inset, x, yBase, z, { color: frameColor });
  b.cyl(frameKey, width * 0.5, width * 0.5, inset, 8, x, yBase + height * 0.72, z, {
    rx: Math.PI / 2,
    color: frameColor,
  });
  b.box(glowKey, width * 0.62, height * 0.6, inset * 1.15, x, yBase + height * 0.08, z + inset * 0.2);
  b.cyl(glowKey, width * 0.31, width * 0.31, inset * 1.15, 8, x, yBase + height * 0.68, z + inset * 0.2, {
    rx: Math.PI / 2,
  });
}

/** A jagged faceted crystal shard standing on yBase. */
export function crystalShard(
  b: MiniBuilder,
  bodyKey: string,
  coreKey: string | null,
  x: number,
  yBase: number,
  z: number,
  radius: number,
  height: number,
  tiltX = 0,
  tiltZ = 0,
  sides = 5,
): void {
  b.cyl(bodyKey, radius * 0.72, radius, height * 0.68, sides, x, yBase, z, { rx: tiltX, rz: tiltZ });
  b.cone(bodyKey, radius * 0.72, height * 0.32, sides, x, yBase + height * 0.68, z, { rx: tiltX, rz: tiltZ });
  if (coreKey) {
    b.octa(coreKey, radius * 0.42, x, yBase + height * 0.55, z, {
      sx: 0.8,
      sy: height * 0.32 / Math.max(radius, 0.001) * 0.5,
      sz: 0.8,
    });
  }
}
