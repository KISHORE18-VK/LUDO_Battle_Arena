import { createElement } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import {
  HOUSE_GEOMETRIES,
  HOUSE_SLOT_RADIUS,
  type BoardPolygon,
} from "@/features/game/board/boardGeometry";
import { BOARD_HOUSE_COLOURS, BOARD_PALETTE } from "@/features/game/board/boardPalette";
import BoardHouses from "@/features/game/board/BoardHouses";
import { createCoinBoardProjection } from "@/animations/coins/utils/characterTransform";
import { HOUSE_MINIATURE_CONFIGS } from "@/animations/coins/environment/houseMiniatureConfig";
import {
  calculateHouseMiniaturePlacement,
  type HouseMiniaturePlacement,
} from "@/animations/coins/utils/houseMiniaturePlacement";
import {
  calculateHouseMiniatureTransform,
  type HouseMiniatureTransform,
} from "@/animations/coins/environment/houseMiniatureTransform";
import { createHouseBiomeLayout } from "@/animations/coins/environment/houseMiniatureBiomeLayout";
import {
  BIOME_GROUND_MATERIAL,
  BIOME_GROUND_Y,
  signedDistanceToConvexPolygon,
} from "@/animations/coins/environment/biomeTerrain";
import { BIOME_TERRAIN_BASES } from "@/animations/coins/environment/biomeTerrainTexture";
import { buildMiniatureParts } from "@/animations/coins/components/miniatures";
import type { HouseId } from "@/types";
import type {
  HouseBiomeLayout,
  MiniatureDimensions,
} from "@/animations/coins/environment/houseMiniatureTypes";

const HOUSE_IDS: HouseId[] = ["VALKYRIE", "DRAKONIS", "NORTHWOLF", "ELDERGROVE", "ARCANUM", "IRONCLAD"];

function resolve(houseId: HouseId): {
  placement: HouseMiniaturePlacement;
  transform: HouseMiniatureTransform;
} {
  const entry = HOUSE_GEOMETRIES.find((house) => house.houseId === houseId)!;
  const placement = calculateHouseMiniaturePlacement(entry.polygon, { coinRadius: HOUSE_SLOT_RADIUS });
  const transform = calculateHouseMiniatureTransform(
    placement,
    HOUSE_MINIATURE_CONFIGS[houseId],
    createCoinBoardProjection(),
  );
  return { placement, transform };
}

function dimensionsFor(transform: HouseMiniatureTransform): MiniatureDimensions {
  return {
    width: transform.width,
    depth: transform.depth,
    height: transform.height,
    unit: transform.unit,
  };
}

function resolveBiome(houseId: HouseId): {
  polygon: BoardPolygon;
  placement: HouseMiniaturePlacement;
  transform: HouseMiniatureTransform;
  layout: HouseBiomeLayout;
} {
  const entry = HOUSE_GEOMETRIES.find((house) => house.houseId === houseId)!;
  const projection = createCoinBoardProjection();
  const placement = calculateHouseMiniaturePlacement(entry.polygon, { coinRadius: HOUSE_SLOT_RADIUS });
  const transform = calculateHouseMiniatureTransform(
    placement,
    HOUSE_MINIATURE_CONFIGS[houseId],
    projection,
  );
  const layout = createHouseBiomeLayout(
    entry.polygon,
    placement,
    transform,
    projection,
    HOUSE_SLOT_RADIUS,
  );
  return { polygon: entry.polygon, placement, transform, layout };
}

/** Signed distance of a board point to the real house polygon (inside > 0). */
function boardSignedDistance(bx: number, by: number, polygon: BoardPolygon): number {
  let area = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    area += a.x * b.y - b.x * a.y;
  }
  const orientation = area >= 0 ? 1 : -1;
  let minimum = Infinity;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) continue;
    const nx = (-dy / length) * orientation;
    const ny = (dx / length) * orientation;
    minimum = Math.min(minimum, (bx - a.x) * nx + (by - a.y) * ny);
  }
  return minimum;
}

function localPolygonArea(points: readonly { x: number; z: number }[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    area += a.x * b.z - b.x * a.z;
  }
  return Math.abs(area) * 0.5;
}

describe("house miniature dioramas", () => {
  it("assigns a unique world, centrepiece and model to every house", () => {
    expect(new Set(HOUSE_IDS.map((id) => HOUSE_MINIATURE_CONFIGS[id].worldName)).size).toBe(6);
    expect(new Set(HOUSE_IDS.map((id) => HOUSE_MINIATURE_CONFIGS[id].model)).size).toBe(6);
    expect(new Set(HOUSE_IDS.map((id) => HOUSE_MINIATURE_CONFIGS[id].centrepiece)).size).toBe(6);
    for (const houseId of HOUSE_IDS) {
      expect(HOUSE_MINIATURE_CONFIGS[houseId].houseId).toBe(houseId);
      expect(HOUSE_MINIATURE_CONFIGS[houseId].model).toBe(houseId.toLowerCase());
    }
  });

  it("derives a camera-facing transform from the validated placement", () => {
    const projection = createCoinBoardProjection();
    for (const houseId of HOUSE_IDS) {
      const { placement, transform } = resolve(houseId);
      expect(transform.width).toBeGreaterThan(0);
      expect(transform.depth).toBeGreaterThan(0);
      expect(transform.height).toBeGreaterThan(0);
      expect(transform.risePx).toBeLessThanOrEqual(placement.maxSafeHeightPx + 1e-6);
      expect(transform.position[2]).toBeCloseTo(transform.ground.z, 6);
      const facing = Math.atan2(
        projection.camera.position.x - transform.ground.x,
        projection.camera.position.z - transform.ground.z,
      );
      expect(transform.yaw).toBeCloseTo(facing + (HOUSE_MINIATURE_CONFIGS[houseId].yawOffset ?? 0), 9);
    }
  });

  it("builds finite, detailed geometry using only declared materials", () => {
    for (const houseId of HOUSE_IDS) {
      const { transform } = resolve(houseId);
      const config = HOUSE_MINIATURE_CONFIGS[houseId];
      const parts = buildMiniatureParts(config.model, dimensionsFor(transform));
      expect(parts.length, `${houseId} material groups`).toBeGreaterThanOrEqual(8);
      let vertices = 0;
      for (const part of parts) {
        expect(config.materials[part.key], `${houseId} material ${part.key}`).toBeDefined();
        const position = part.geometry.getAttribute("position");
        expect(position.count).toBeGreaterThan(0);
        vertices += position.count;
        expect(part.geometry.getAttribute("color").count).toBe(position.count);
        expect(part.geometry.getAttribute("normal").count).toBe(position.count);
        for (let index = 0; index < position.count; index += 1) {
          expect(Number.isFinite(position.getX(index))).toBe(true);
          expect(Number.isFinite(position.getY(index))).toBe(true);
          expect(Number.isFinite(position.getZ(index))).toBe(true);
        }
        part.geometry.dispose();
      }
      expect(vertices, `${houseId} vertex detail`).toBeGreaterThan(8000);
    }
  });

  it("keeps every projected silhouette clear of the four house coins", () => {
    const projection = createCoinBoardProjection();
    const camera = projection.camera;
    for (const houseId of HOUSE_IDS) {
      const { placement, transform } = resolve(houseId);
      const config = HOUSE_MINIATURE_CONFIGS[houseId];
      const parts = buildMiniatureParts(config.model, dimensionsFor(transform));
      const cos = Math.cos(transform.yaw);
      const sin = Math.sin(transform.yaw);
      const closest = placement.coinAnchors.map(() => Infinity);
      const point = new Vector3();
      for (const part of parts) {
        const position = part.geometry.getAttribute("position");
        // Sample every vertex; merged geometries repeat corners, which is fine
        // for a conservative minimum-distance check.
        for (let index = 0; index < position.count; index += 1) {
          const lx = position.getX(index);
          const ly = position.getY(index);
          const lz = position.getZ(index);
          point
            .set(
              transform.position[0] + lx * cos + lz * sin,
              ly,
              transform.position[2] - lx * sin + lz * cos,
            )
            .project(camera);
          const boardX = (point.x + 1) * 300;
          const boardY = (1 - point.y) * 300;
          placement.coinAnchors.forEach((anchor, coinIndex) => {
            const distance = Math.hypot(boardX - anchor.x, boardY - anchor.y);
            if (distance < closest[coinIndex]) closest[coinIndex] = distance;
          });
        }
        part.geometry.dispose();
      }
      const nearest = Math.min(...closest);
      expect(
        nearest,
        `${houseId} silhouette must not overlap coins (nearest centre distance ${nearest.toFixed(1)}px)`,
      ).toBeGreaterThan(HOUSE_SLOT_RADIUS + 4);
    }
  });

  it("covers the whole house polygon with opaque themed terrain", () => {
    for (const houseId of HOUSE_IDS) {
      const { transform, layout } = resolveBiome(houseId);
      const config = HOUSE_MINIATURE_CONFIGS[houseId];
      expect(config.materials.terrain, `${houseId} terrain material`).toBeDefined();
      expect(config.materials.terrain.biomeSurface, `${houseId} biome surface flag`).toBe(true);
      expect(BIOME_TERRAIN_BASES[houseId]).toMatch(/^#[0-9a-f]{6}$/i);

      const parts = buildMiniatureParts(config.model, dimensionsFor(transform), layout);
      const terrain = parts.find((part) => part.key === BIOME_GROUND_MATERIAL);
      expect(terrain, `${houseId} terrain part`).toBeDefined();
      const position = terrain!.geometry.getAttribute("position");
      expect(position.count).toBeGreaterThanOrEqual(6);

      const polygonArea = localPolygonArea(layout.groundPolygon);
      const polygon = layout.groundPolygon;
      let triangleArea = 0;
      for (let index = 0; index < position.count; index += 3) {
        const a = { x: position.getX(index), z: position.getZ(index) };
        const b = { x: position.getX(index + 1), z: position.getZ(index + 1) };
        const c = { x: position.getX(index + 2), z: position.getZ(index + 2) };
        triangleArea += Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) * 0.5;
        for (const vertex of [a, b, c]) {
          // Every terrain vertex sits on the wedge boundary or inside it.
          expect(
            signedDistanceToConvexPolygon(vertex, polygon),
            `${houseId} terrain vertex inside polygon`,
          ).toBeGreaterThan(-1e-4);
        }
      }
      for (let index = 0; index < position.count; index += 1) {
        expect(position.getY(index)).toBeCloseTo(BIOME_GROUND_Y, 6);
      }
      // The ground triangulation covers the entire (inset) house polygon.
      expect(
        Math.abs(triangleArea - polygonArea) / polygonArea,
        `${houseId} ground triangle area matches polygon area`,
      ).toBeLessThan(1e-3);

      for (const part of parts) part.geometry.dispose();
    }
  });

  it("scatters themed props across every gap without touching coins or edges", () => {
    for (const houseId of HOUSE_IDS) {
      const { polygon, transform, layout } = resolveBiome(houseId);
      const config = HOUSE_MINIATURE_CONFIGS[houseId];
      const dims = dimensionsFor(transform);
      const baseParts = buildMiniatureParts(config.model, dims);
      const baseCounts = new Map<string, number>();
      for (const part of baseParts) {
        baseCounts.set(part.key, part.geometry.getAttribute("position").count);
        part.geometry.dispose();
      }

      const parts = buildMiniatureParts(config.model, dims, layout);
      expect(parts.length).toBeGreaterThan(baseCounts.size);
      // Same screen-space separation contract used for the centrepiece.
      const minimumCoinDistance = HOUSE_SLOT_RADIUS + 4;
      let propVertices = 0;
      let propMaterialKeys = 0;

      for (const part of parts) {
        expect(config.materials[part.key], `${houseId} material ${part.key}`).toBeDefined();
        const position = part.geometry.getAttribute("position");
        const start = part.key === BIOME_GROUND_MATERIAL ? 0 : (baseCounts.get(part.key) ?? 0);
        if (part.key !== BIOME_GROUND_MATERIAL) {
          const extra = position.count - start;
          if (extra > 0) {
            propVertices += extra;
            propMaterialKeys += 1;
          }
        }
        if (part.key === BIOME_GROUND_MATERIAL) continue;
        for (let index = start; index < position.count; index += 1) {
          const board = layout.projectLocal(
            position.getX(index),
            position.getY(index),
            position.getZ(index),
          );
          expect(
            boardSignedDistance(board.x, board.y, polygon),
            `${houseId} biome prop vertex inside wedge`,
          ).toBeGreaterThan(-0.5);
          for (const coin of layout.coins) {
            const distance = Math.hypot(board.x - coin.boardX, board.y - coin.boardY);
            expect(
              distance,
              `${houseId} biome prop vertex clear of coin`,
            ).toBeGreaterThan(minimumCoinDistance);
          }
        }
      }
      expect(propVertices, `${houseId} biome prop vertices`).toBeGreaterThan(1500);
      expect(propMaterialKeys, `${houseId} biome prop material variety`).toBeGreaterThanOrEqual(3);
      for (const part of parts) part.geometry.dispose();
    }
  });

  it("paints house wedges with a neutral base instead of flat house colour", () => {
    const { container, unmount } = render(createElement(BoardHouses));
    const sectors = Array.from(container.querySelectorAll('[data-testid="house-sector"]'));
    expect(sectors).toHaveLength(6);
    for (const sector of sectors) {
      const houseId = sector.getAttribute("data-house") as HouseId;
      const fill = sector.getAttribute("fill");
      expect(fill, `${houseId} wedge fill`).toBe(BOARD_PALETTE.houseBase);
      expect(fill).not.toBe(BOARD_HOUSE_COLOURS[houseId]);
    }
    unmount();
  });
});
