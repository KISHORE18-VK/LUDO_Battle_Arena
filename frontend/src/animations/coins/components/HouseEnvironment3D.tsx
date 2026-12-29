/* Six premium 3D fantasy miniature dioramas, one per house, rendered inside the
 * shared character-coin Three.js scene.
 *
 * Each diorama is built procedurally as a handful of merged BufferGeometries
 * (one per material) by pure deterministic generators. Placement comes from
 * the real house polygon, so the model always sits between the four coins,
 * clears every track cell, faces the gameplay camera and stays within the
 * validated screen-space height budget. */

import { useEffect, useMemo } from "react";
import { CanvasTexture, RepeatWrapping, type Material, type Texture } from "three";
import {
  HOUSE_GEOMETRIES,
  HOUSE_SLOT_RADIUS,
} from "@/features/game/board/boardGeometry";
import {
  normalizeDegrees,
  visualHousePolygon,
} from "@/features/game/board/boardOrientation";
import type { BoardProjection } from "@/animations/dice/utils/boardProjection";
import type { HouseId } from "@/types";
import { HOUSE_MINIATURE_CONFIGS } from "../environment/houseMiniatureConfig";
import { createHouseBiomeLayout } from "../environment/houseMiniatureBiomeLayout";
import { createBiomeTerrainTexture } from "../environment/biomeTerrainTexture";
import {
  calculateHouseMiniatureTransform,
  type HouseMiniatureTransform,
} from "../environment/houseMiniatureTransform";
import type {
  HouseBiomeLayout,
  HouseMiniatureConfig,
  MiniatureBumpKind,
  MiniaturePart,
} from "../environment/houseMiniatureTypes";
import {
  createHouseMiniatureMaterials,
  type MiniatureBumpTextures,
} from "../environment/miniatureMaterials";
import { calculateHouseMiniaturePlacement } from "../utils/houseMiniaturePlacement";
import { buildMiniatureParts } from "./miniatures";
import HouseAmbientEffects3D from "./HouseAmbientEffects3D";
import HouseBeacon3D from "./HouseBeacon3D";
import type { HouseFlashEvent } from "../environment/houseActivity";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface HouseEnvironment3DProps {
  projection: BoardProjection;
  /** Viewer-anchored rotation around the board centre (clockwise degrees). */
  rotationDegrees?: number;
  /** The house whose turn it currently is, if any. */
  activeHouseId?: HouseId | null;
  /** Most recent capture/finish flashes, keyed by the house they target. */
  houseFlashes?: Readonly<Partial<Record<HouseId, HouseFlashEvent>>>;
}

interface ResolvedHouse {
  readonly houseId: HouseId;
  readonly config: HouseMiniatureConfig;
  readonly transform: HouseMiniatureTransform;
  readonly layout: HouseBiomeLayout;
}

interface BuiltHouse {
  readonly houseId: HouseId;
  readonly config: HouseMiniatureConfig;
  readonly transform: HouseMiniatureTransform;
  readonly layout: HouseBiomeLayout;
  readonly parts: readonly MiniaturePart[];
  readonly materials: Readonly<Record<string, Material>>;
  readonly textures: readonly Texture[];
}

/* --------------------------- procedural bump maps -------------------------- */

function makeNoiseBump(
  size: number,
  seed: number,
  fill: (context: CanvasRenderingContext2D, random: () => number) => void,
): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  let state = seed;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const image = context.createImageData(size, size);
  for (let index = 0; index < image.data.length; index += 4) {
    const value = Math.round(88 + random() * 120);
    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  fill(context, random);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = 8;
  return texture;
}

function createBumpTextures(): MiniatureBumpTextures {
  const stone = makeNoiseBump(128, 19, (context) => {
    context.strokeStyle = "rgba(18, 18, 18, .8)";
    context.lineWidth = 1.6;
    for (let row = 0; row < 4; row += 1) {
      context.beginPath();
      const y = row * 32 + 16;
      context.moveTo(0, y);
      for (let x = 0; x <= 128; x += 16) {
        context.lineTo(x, y + (((row + x / 16) % 2) - 0.5) * 6);
      }
      context.stroke();
    }
    for (let col = 0; col < 4; col += 1) {
      for (let row = 0; row < 4; row += 1) {
        const x = col * 32 + (row % 2) * 16;
        const y = row * 32;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + ((col + row) % 3 - 1) * 5, y + 32);
        context.stroke();
      }
    }
  });
  const fine = makeNoiseBump(96, 733, (context, random) => {
    context.strokeStyle = "rgba(30, 30, 30, .35)";
    context.lineWidth = 1;
    for (let index = 0; index < 36; index += 1) {
      const x = random() * 96;
      const y = random() * 96;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + (random() - 0.5) * 18, y + (random() - 0.5) * 18);
      context.stroke();
    }
  });
  const wood = makeNoiseBump(128, 4099, (context) => {
    context.strokeStyle = "rgba(22, 16, 10, .72)";
    context.lineWidth = 2;
    for (let line = 0; line < 22; line += 1) {
      context.beginPath();
      const y = line * 6 + 3;
      context.moveTo(0, y);
      for (let x = 0; x <= 128; x += 16) {
        context.lineTo(x, y + Math.sin(x * 0.15 + line) * 2.4);
      }
      context.stroke();
    }
  });
  const ice = makeNoiseBump(128, 2039, (context, random) => {
    context.strokeStyle = "rgba(30, 40, 60, .4)";
    context.lineWidth = 1.2;
    for (let index = 0; index < 26; index += 1) {
      const x = random() * 128;
      const y = random() * 128;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + (random() - 0.5) * 60, y + (random() - 0.5) * 60);
      context.stroke();
    }
  });
  const textures: Partial<Record<MiniatureBumpKind, Texture>> = {};
  if (stone) textures.stone = stone;
  if (fine) textures.fine = fine;
  if (wood) textures.wood = wood;
  if (ice) textures.ice = ice;
  return textures;
}

/* ------------------------------- scene part -------------------------------- */

export default function HouseEnvironment3D({
  projection,
  rotationDegrees = 0,
  activeHouseId = null,
  houseFlashes,
}: HouseEnvironment3DProps) {
  const rotation = normalizeDegrees(rotationDegrees);
  const reducedMotion = useMemo(prefersReducedMotion, []);
  const textures = useMemo(() => createBumpTextures(), []);
  useEffect(
    () => () => {
      Object.values(textures).forEach((texture) => texture?.dispose());
    },
    [textures],
  );

  const resolved = useMemo<ResolvedHouse[]>(() => {
    const houses: ResolvedHouse[] = [];
    for (const entry of HOUSE_GEOMETRIES) {
      const config = HOUSE_MINIATURE_CONFIGS[entry.houseId as HouseId];
      if (!config) continue;
      try {
        // Placement and biome terrain follow the rotated house wedge while the
        // miniature itself keeps its camera-facing yaw.
        const polygon = visualHousePolygon(entry.index, rotation);
        const placement = calculateHouseMiniaturePlacement(polygon, {
          coinRadius: HOUSE_SLOT_RADIUS,
        });
        const transform = calculateHouseMiniatureTransform(placement, config, projection);
        const layout = createHouseBiomeLayout(
          polygon,
          placement,
          transform,
          projection,
          HOUSE_SLOT_RADIUS,
        );
        houses.push({ houseId: config.houseId, config, transform, layout });
      } catch (error) {
        // A single invalid placement must never take down the board scene.
        console.error(`House miniature skipped for ${entry.houseId}`, error);
      }
    }
    return houses;
  }, [projection, rotation]);

  const built = useMemo<BuiltHouse[]>(() =>
    resolved.map(({ houseId, config, transform, layout }) => {
      const dims = {
        width: transform.width,
        depth: transform.depth,
        height: transform.height,
        unit: transform.unit,
      };
      const parts = buildMiniatureParts(config.model, dims, layout);
      const terrainTexture = createBiomeTerrainTexture(houseId, layout, dims);
      const biomeTextures: Texture[] = terrainTexture ? [terrainTexture] : [];
      const biomeMaps: Record<string, Texture> = terrainTexture ? { terrain: terrainTexture } : {};
      const materials = createHouseMiniatureMaterials(config, textures, biomeMaps);
      return { houseId, config, transform, layout, parts, materials, textures: biomeTextures };
    }), [resolved, textures]);

  useEffect(
    () => () => {
      for (const house of built) {
        for (const part of house.parts) part.geometry.dispose();
        for (const material of Object.values(house.materials)) material.dispose();
        for (const texture of house.textures) texture.dispose();
      }
    },
    [built],
  );

  return (
    <>
      {built.map((house) => (
        <group
          key={house.houseId}
          name={`house-miniature-${house.houseId}`}
          position={[house.transform.position[0], house.transform.position[1], house.transform.position[2]]}
          rotation={[0, house.transform.yaw, 0]}
        >
          {house.parts.map((part) => {
            const material = house.materials[part.key];
            if (!material) return null;
            return (
              <mesh
                key={part.key}
                name={`house-miniature-${house.houseId}-${part.key}`}
                geometry={part.geometry}
                material={material}
                castShadow={!material.transparent}
                receiveShadow
              />
            );
          })}
          <HouseBeacon3D
            houseId={house.houseId}
            layout={house.layout}
            dims={{
              width: house.transform.width,
              depth: house.transform.depth,
              height: house.transform.height,
              unit: house.transform.unit,
            }}
            reduced={reducedMotion}
            isActiveTurn={house.houseId === activeHouseId}
            flash={houseFlashes?.[house.houseId] ?? null}
          />
          <HouseAmbientEffects3D
            houseId={house.houseId}
            layout={house.layout}
            dims={{
              width: house.transform.width,
              depth: house.transform.depth,
              height: house.transform.height,
              unit: house.transform.unit,
            }}
          />
        </group>
      ))}
    </>
  );
}
