/* Shared geometry + deterministic scatter utilities that let each house
 * diorama fill its entire real polygon with themed terrain and props.
 *
 * Coordinate conventions follow HouseBiomeLayout: local X/Z ground plane in
 * world units around the miniature centre, board SVG pixels (0..600) for
 * screen-space checks, +Y up. Everything here is pure and deterministic. */

import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import type { MiniBuilder } from "./miniatureBuilder";
import type {
  HouseBiomeLayout,
  MiniatureDimensions,
  MiniatureLocalPoint,
} from "./houseMiniatureTypes";

/** Slightly above the y=0 coin ground so the terrain never z-fights it. */
export const BIOME_GROUND_Y = 0.0002;
/** Material group key of the full-polygon themed terrain surface. */
export const BIOME_GROUND_MATERIAL = "terrain";
/** Screen-space cut-out radius around each coin (badge + halo stay visible). */
export const BIOME_COIN_HOLE_RADIUS_PX = 20;
/** Minimum screen-space gap between any prop vertex and a coin centre. */
export const BIOME_COIN_CLEARANCE_PX = 6.5;
/** Minimum screen-space gap between a prop silhouette and the wedge outline. */
export const BIOME_SCREEN_EDGE_MARGIN_PX = 1.2;
/** Conservative fractions of the centrepiece footprint reserved for it. */
export const BIOME_CENTRAL_WIDTH_FRACTION = 0.55;
export const BIOME_CENTRAL_DEPTH_FRACTION = 0.66;
export const BIOME_CENTRAL_MARGIN = 0.004;

function polygonSignedArea(polygon: readonly MiniatureLocalPoint[]): number {
  let area = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

/** Signed distance (local units) from a point to a convex X/Z polygon. */
export function signedDistanceToConvexPolygon(
  point: MiniatureLocalPoint,
  polygon: readonly MiniatureLocalPoint[],
): number {
  const orientation = polygonSignedArea(polygon) >= 0 ? 1 : -1;
  let minimum = Infinity;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length === 0) continue;
    // Inward normal for a CCW polygon is (-dz, dx).
    const nx = (-dz / length) * orientation;
    const nz = (dx / length) * orientation;
    minimum = Math.min(minimum, (point.x - a.x) * nx + (point.z - a.z) * nz);
  }
  return minimum;
}

function buildGroundGeometry(layout: HouseBiomeLayout): BufferGeometry {
  const contour = layout.groundPolygon.map((point) => new Vector2(point.x, point.z));
  const faces = ShapeUtils.triangulateShape(contour, []);
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushVertex = (point: MiniatureLocalPoint) => {
    positions.push(point.x, BIOME_GROUND_Y, point.z);
    const board = layout.projectLocal(point.x, BIOME_GROUND_Y, point.z);
    uvs.push(board.x / 600, 1 - board.y / 600);
  };
  for (const face of faces) {
    const [ia, ib, ic] = face;
    const a = layout.groundPolygon[ia];
    const b = layout.groundPolygon[ib];
    const c = layout.groundPolygon[ic];
    const normalY = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
    // Ensure the triangle faces +Y so the surface is visible from the camera.
    if (normalY >= 0) {
      pushVertex(a);
      pushVertex(b);
      pushVertex(c);
    } else {
      pushVertex(a);
      pushVertex(c);
      pushVertex(b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Adds the opaque themed terrain mesh covering the entire (slightly inset)
 * real house polygon. Its UVs map board SVG pixels so the runtime biome map
 * paints the ground and cuts clean holes around the four coin anchors.
 */
export function addBiomeGround(b: MiniBuilder, layout: HouseBiomeLayout): void {
  b.add(BIOME_GROUND_MATERIAL, buildGroundGeometry(layout));
}

export interface BiomeSite {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface BiomeSiteRequest {
  /** Footprint radius of one prop in local world units. */
  readonly radius: number;
  /** Total prop height in local world units. */
  readonly height: number;
  /** Maximum number of props to place in this pass. */
  readonly count: number;
  /** Candidate grid step (defaults to roughly 1.25x radius). */
  readonly step?: number;
  /** Extra gap kept between two prop footprints. */
  readonly gap?: number;
  /** Extra local inset from the ground polygon boundary. */
  readonly inset?: number;
  /** Optional local-space filter (e.g. only the front band). */
  readonly zone?: (x: number, z: number) => boolean;
  /** Optional hand-picked candidate anchors tested before the grid. */
  readonly preferred?: ReadonlyArray<MiniatureLocalPoint>;
}

/**
 * Deterministic site planner shared by all six biomes. A candidate can only
 * become a site when:
 *  - its whole footprint stays inside the house's terrain polygon,
 *  - it clears the reserved centrepiece rectangle,
 *  - its projected silhouette stays inside the house wedge on screen and
 *    clear of every coin marker by the required screen-space gap,
 *  - it does not collide with an already placed biome prop.
 */
export class BiomeSitePlanner {
  readonly sites: BiomeSite[] = [];
  private readonly boardOrientation: number;

  constructor(
    private readonly layout: HouseBiomeLayout,
    private readonly dims: MiniatureDimensions,
    private readonly rng: () => number,
  ) {
    const board = layout.boardPolygon;
    let area = 0;
    for (let index = 0; index < board.length; index += 1) {
      const a = board[index];
      const b = board[(index + 1) % board.length];
      area += a.x * b.y - b.x * a.y;
    }
    this.boardOrientation = area >= 0 ? 1 : -1;
    for (const point of layout.groundPolygon) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) {
        throw new Error("Biome layout has non-finite terrain vertices");
      }
    }
  }

  get centreHalfWidth(): number {
    return this.dims.width * BIOME_CENTRAL_WIDTH_FRACTION;
  }

  get centreHalfDepth(): number {
    return this.dims.depth * BIOME_CENTRAL_DEPTH_FRACTION;
  }

  private boardSignedDistance(bx: number, by: number): number {
    const polygon = this.layout.boardPolygon;
    let minimum = Infinity;
    for (let index = 0; index < polygon.length; index += 1) {
      const a = polygon[index];
      const b = polygon[(index + 1) % polygon.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length === 0) continue;
      // Inward normal consistent with the SVG polygon winding.
      const nx = (-dy / length) * this.boardOrientation;
      const ny = (dx / length) * this.boardOrientation;
      minimum = Math.min(minimum, (bx - a.x) * nx + (by - a.y) * ny);
    }
    return minimum;
  }

  private clearsCoinsOnScreen(bx: number, by: number): boolean {
    const minimum =
      this.layout.coinScreenRadius + BIOME_COIN_CLEARANCE_PX;
    for (const coin of this.layout.coins) {
      if (coin.boardX === undefined || coin.boardY === undefined) continue;
      if (Math.hypot(bx - coin.boardX, by - coin.boardY) < minimum) return false;
    }
    return true;
  }

  private silhouetteClear(x: number, z: number, radius: number, height: number): boolean {
    const sampleClear = (px: number, py: number, pz: number): boolean => {
      const board = this.layout.projectLocal(px, py, pz);
      return (
        this.boardSignedDistance(board.x, board.y) >= BIOME_SCREEN_EDGE_MARGIN_PX &&
        this.clearsCoinsOnScreen(board.x, board.y)
      );
    };
    if (!sampleClear(x, 0, z) || !sampleClear(x, height, z)) return false;
    for (let direction = 0; direction < 8; direction += 1) {
      const angle = (direction / 8) * Math.PI * 2;
      const px = x + Math.cos(angle) * radius;
      const pz = z + Math.sin(angle) * radius;
      if (!sampleClear(px, 0, pz) || !sampleClear(px, height, pz)) return false;
    }
    return true;
  }

  isAvailable(x: number, z: number, radius: number, height: number, gap = 0.0025, inset = 0): boolean {
    if (![x, z, radius, height].every(Number.isFinite) || radius <= 0 || height <= 0) return false;
    // 1. Whole footprint inside the terrain polygon.
    if (signedDistanceToConvexPolygon({ x, z }, this.layout.groundPolygon) < radius + inset) {
      return false;
    }
    // 2. Clear of the reserved centrepiece rectangle.
    const dx = Math.max(Math.abs(x) - this.centreHalfWidth, 0);
    const dz = Math.max(Math.abs(z) - this.centreHalfDepth, 0);
    if (Math.hypot(dx, dz) < radius + BIOME_CENTRAL_MARGIN) return false;
    // 3. Clear of previously placed biome props.
    for (const site of this.sites) {
      const needed = radius + site.radius + gap;
      if ((x - site.x) ** 2 + (z - site.z) ** 2 < needed * needed) return false;
    }
    // 4. Projected silhouette stays inside the wedge and clear of the coins.
    return this.silhouetteClear(x, z, radius, height);
  }

  /** Reserve a site at an explicit anchor (returns false when unavailable). */
  tryPlaceAt(
    x: number,
    z: number,
    radius: number,
    height: number,
    gap = 0.0025,
    inset = 0,
  ): boolean {
    if (!this.isAvailable(x, z, radius, height, gap, inset)) return false;
    this.sites.push({ x, z, radius });
    return true;
  }

  findSites(request: BiomeSiteRequest): BiomeSite[] {
    const {
      radius,
      height,
      count,
      step = Math.max(radius * 1.25, 0.02),
      gap = 0.0025,
      inset = 0,
      zone,
      preferred = [],
    } = request;
    if (count <= 0) return [];
    const placed: BiomeSite[] = [];

    for (const point of preferred) {
      if (placed.length >= count) break;
      if (zone && !zone(point.x, point.z)) continue;
      if (this.tryPlaceAt(point.x, point.z, radius, height, gap, inset)) {
        placed.push({ x: point.x, z: point.z, radius });
      }
    }
    if (placed.length >= count) return placed;

    const polygon = this.layout.groundPolygon;
    const xs = polygon.map((point) => point.x);
    const zs = polygon.map((point) => point.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const offsetX = this.rng() * step;
    const offsetZ = this.rng() * step;
    const candidates: Array<{ x: number; z: number }> = [];
    for (let gx = minX - step + offsetX; gx <= maxX + step; gx += step) {
      for (let gz = minZ - step + offsetZ; gz <= maxZ + step; gz += step) {
        if (gx < minX - step * 0.5 || gx > maxX + step * 0.5) continue;
        if (gz < minZ - step * 0.5 || gz > maxZ + step * 0.5) continue;
        const x = gx + (this.rng() - 0.5) * step * 0.7;
        const z = gz + (this.rng() - 0.5) * step * 0.7;
        if (zone && !zone(x, z)) continue;
        candidates.push({ x, z });
      }
    }
    // Deterministic Fisher-Yates shuffle so passes cover the wedge evenly.
    for (let index = candidates.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(this.rng() * (index + 1));
      [candidates[index], candidates[swap]] = [candidates[swap], candidates[index]];
    }
    for (const candidate of candidates) {
      if (placed.length >= count) break;
      if (this.tryPlaceAt(candidate.x, candidate.z, radius, height, gap, inset)) {
        placed.push({ x: candidate.x, z: candidate.z, radius });
      }
    }
    return placed;
  }
}
