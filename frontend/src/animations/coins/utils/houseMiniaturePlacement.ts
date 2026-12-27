import type { Point, BoardPolygon } from "@/features/game/board/boardGeometry";

export interface HouseMiniaturePlacement {
  readonly center: Point;
  readonly coinAnchors: readonly Point[];
  /** Radius of a circular, board-plane footprint that clears every coin and edge. */
  readonly maxFootprintRadius: number;
  readonly polygonClearance: number;
}

export interface HouseMiniaturePlacementOptions {
  readonly coinRadius: number;
  readonly coinClearance?: number;
  readonly edgeClearance?: number;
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

/**
 * Place one token inward from each actual house vertex. The returned centre
 * and footprint are derived from the polygon and validated against coin and
 * boundary clearances; invalid or undersized houses fail explicitly.
 */
export function calculateHouseMiniaturePlacement(
  polygon: BoardPolygon,
  { coinRadius, coinClearance = 4, edgeClearance: edgeMargin = 2 }: HouseMiniaturePlacementOptions,
): HouseMiniaturePlacement {
  if (polygon.length < 3 || !Number.isFinite(coinRadius) || coinRadius <= 0) {
    throw new Error("House miniature placement requires a polygon and positive coin radius");
  }
  const center = polygon.reduce(
    (sum, point) => ({ x: sum.x + point.x / polygon.length, y: sum.y + point.y / polygon.length }),
    { x: 0, y: 0 },
  );
  if (!isInsidePolygon(center, polygon)) {
    throw new Error("House polygon does not have a usable interior centroid");
  }

  const coinAnchors = polygon.map((vertex) => ({
    x: center.x + (vertex.x - center.x) * 0.68,
    y: center.y + (vertex.y - center.y) * 0.68,
  }));
  for (const anchor of coinAnchors) {
    if (!isInsidePolygon(anchor, polygon) || edgeClearance(anchor, polygon) < coinRadius + edgeMargin) {
      throw new Error("House polygon cannot safely contain its four perimeter coins");
    }
  }

  const polygonClearance = edgeClearance(center, polygon);
  const maxFootprintRadius = Math.min(
    polygonClearance - edgeMargin,
    ...coinAnchors.map((anchor) => distance(center, anchor) - coinRadius - coinClearance),
  );
  if (!(maxFootprintRadius > 0)) {
    throw new Error("House polygon has no safe central miniature footprint");
  }
  return { center, coinAnchors, maxFootprintRadius, polygonClearance };
}
