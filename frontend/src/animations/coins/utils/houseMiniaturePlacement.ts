import type { Point, BoardPolygon } from "@/features/game/board/boardGeometry";

/**
 * Pure geometry for the five-piece house composition:
 * four existing coins near the polygon's four available corner regions and one
 * central miniature in the largest validated area left between them.
 *
 * All coordinates are board SVG pixels (0..600). Nothing here knows about
 * React, Three.js or gameplay: the result is either a safe placement or a
 * thrown validation error.
 */
export interface HouseMiniaturePlacement {
  /** Centre of the four coin anchors (and of the miniature footprint). */
  readonly center: Point;
  /** Four coin anchors ordered like the polygon's vertices. */
  readonly coinAnchors: readonly Point[];
  /** Largest circular board-plane footprint that clears coins and edges. */
  readonly maxFootprintRadius: number;
  /** Distance from the centre to the nearest polygon edge. */
  readonly polygonClearance: number;
  /**
   * Conservative screen-space height budget (board px) so a miniature rising
   * from the centre cannot cover a coin standing behind it.
   */
  readonly maxSafeHeightPx: number;
  /** Uniform inward scale applied from each vertex toward the centre. */
  readonly coinInsetScale: number;
}

export interface HouseMiniaturePlacementOptions {
  /** Bounding radius of one existing coin marker. */
  readonly coinRadius: number;
  /** Gap between a coin circle and the circular miniature footprint. */
  readonly coinClearance?: number;
  /** Minimum gap between a coin circle and every polygon edge. */
  readonly edgeClearance?: number;
  /** Horizontal slack used when estimating the safe height budget. */
  readonly heightCheckSlack?: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return distance(point, { x: start.x + t * dx, y: start.y + t * dy });
}

function isInsidePolygon(point: Point, polygon: BoardPolygon): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function edgeClearance(point: Point, polygon: BoardPolygon): number {
  return Math.min(...polygon.map((start, index) =>
    distanceToSegment(point, start, polygon[(index + 1) % polygon.length]),
  ));
}

function safePoint(point: Point, polygon: BoardPolygon, neededClearance: number): boolean {
  return isInsidePolygon(point, polygon)
    && edgeClearance(point, polygon) >= neededClearance - 1e-6;
}

/** Largest uniform vertex->centre scale that keeps the coin inside the polygon. */
function maxInsetScale(
  center: Point,
  vertex: Point,
  polygon: BoardPolygon,
  neededClearance: number,
): number {
  const at = (scale: number): Point => ({
    x: center.x + (vertex.x - center.x) * scale,
    y: center.y + (vertex.y - center.y) * scale,
  });
  if (!safePoint(center, polygon, neededClearance)) return 0;
  if (safePoint(at(1), polygon, neededClearance)) return 1;
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 44; iteration += 1) {
    const middle = (low + high) * 0.5;
    if (safePoint(at(middle), polygon, neededClearance)) low = middle;
    else high = middle;
  }
  return low;
}

/**
 * Place one coin inward from each actual house vertex (uniform scale so the
 * four anchors keep their true centroid at the polygon centre) and derive the
 * largest safe circular footprint and height budget between them.
 */
export function calculateHouseMiniaturePlacement(
  polygon: BoardPolygon,
  {
    coinRadius,
    coinClearance = 4,
    edgeClearance: edgeMargin = 2,
    heightCheckSlack = 6,
  }: HouseMiniaturePlacementOptions,
): HouseMiniaturePlacement {
  if (
    polygon.length < 3 ||
    !Number.isFinite(coinRadius) ||
    coinRadius <= 0 ||
    !Number.isFinite(coinClearance) ||
    coinClearance < 0 ||
    !Number.isFinite(edgeMargin) ||
    edgeMargin < 0
  ) {
    throw new Error("House miniature placement requires a polygon and positive coin radius");
  }
  if (polygon.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new Error("House miniature placement requires finite polygon vertices");
  }

  const center = polygon.reduce(
    (sum, point) => ({ x: sum.x + point.x / polygon.length, y: sum.y + point.y / polygon.length }),
    { x: 0, y: 0 },
  );
  if (!isInsidePolygon(center, polygon)) {
    throw new Error("House polygon does not have a usable interior centroid");
  }

  const neededCoinClearance = coinRadius + edgeMargin;
  const polygonClearance = edgeClearance(center, polygon);
  let coinInsetScale = 1;
  for (const vertex of polygon) {
    coinInsetScale = Math.min(
      coinInsetScale,
      maxInsetScale(center, vertex, polygon, neededCoinClearance),
    );
  }
  if (!(coinInsetScale > 0)) {
    throw new Error("House polygon cannot safely contain its four perimeter coins");
  }

  const coinAnchors = polygon.map((vertex) => ({
    x: center.x + (vertex.x - center.x) * coinInsetScale,
    y: center.y + (vertex.y - center.y) * coinInsetScale,
  }));
  for (const anchor of coinAnchors) {
    if (!safePoint(anchor, polygon, neededCoinClearance)) {
      throw new Error("House polygon cannot safely contain its four perimeter coins");
    }
  }

  const maxFootprintRadius = Math.min(
    polygonClearance - edgeMargin,
    ...coinAnchors.map((anchor) => distance(center, anchor) - coinRadius - coinClearance),
  );
  if (!(maxFootprintRadius > 0)) {
    throw new Error("House polygon has no safe central miniature footprint");
  }

  // Coins in front of the centre are drawn in front of the miniature; only
  // coins behind/above it limit how tall the miniature silhouette may rise.
  const heightLimits = coinAnchors
    .filter((anchor) =>
      anchor.y < center.y - 1 &&
      Math.abs(anchor.x - center.x) < maxFootprintRadius + coinRadius + heightCheckSlack,
    )
    .map((anchor) => center.y - anchor.y - 3);
  const maxSafeHeightPx = heightLimits.length > 0
    ? Math.max(0, Math.min(76, Math.min(...heightLimits)))
    : 56;

  return {
    center,
    coinAnchors,
    maxFootprintRadius,
    polygonClearance,
    maxSafeHeightPx,
    coinInsetScale,
  };
}
