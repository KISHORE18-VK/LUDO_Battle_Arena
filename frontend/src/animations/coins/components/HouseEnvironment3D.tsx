/* Six premium 3D fantasy miniature dioramas, one per house, rendered inside the
 * shared character-coin Three.js scene.
 *
 * Each diorama is built procedurally as a handful of merged BufferGeometries
 * (one per material) by pure deterministic generators. Placement comes from
 * the real house polygon, so the model always sits between the four coins,
 * clears every track cell, faces the gameplay camera and stays within the
 * validated screen-space height budget.
 *
 * Visual quality is tier-aware (materials/env/bump/clearcoat, ambient density)
 * without changing geometry or placement. One shared dynamic point light marks
 * the active house with a smooth colour/position transition; beacons react per
 * house and flash events. All extra resources are disposed on unmount. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  CanvasTexture,
  Color,
  RepeatWrapping,
  Vector3,
  type Material,
  type PointLight,
  type Texture,
} from "three";
import {
  HOUSE_GEOMETRIES,
  HOUSE_SLOT_RADIUS,
} from "@/features/game/board/boardGeometry";
import {
  normalizeDegrees,
  visualHousePolygon,
} from "@/features/game/board/boardOrientation";
import { BOARD_HOUSE_COLOURS } from "@/features/game/board/boardPalette";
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
import {
  detectCoinQualityTier,
  resolveCoinQualitySettings,
  type CoinQualitySettings,
} from "../quality/coinQuality";
import { prefersReducedMotion } from "@/animations/shared/animationUtils";
import { isNearlyEqual, smoothDamp } from "../utils/coinVisualEffects";
import { scheduleIdleTask } from "../utils/idleScheduling";
import { buildMiniatureParts } from "./miniatures";
import HouseAmbientEffects3D from "./HouseAmbientEffects3D";
import HouseBeacon3D from "./HouseBeacon3D";
import type { HouseFlashEvent } from "../environment/houseActivity";

interface HouseEnvironment3DProps {
  projection: BoardProjection;
  /** Viewer-anchored rotation around the board centre (clockwise degrees). */
  rotationDegrees?: number;
  /** The house whose turn it currently is, if any. */
  activeHouseId?: HouseId | null;
  /** Most recent capture/finish flashes, keyed by the house they target. */
  houseFlashes?: Readonly<Partial<Record<HouseId, HouseFlashEvent>>>;
  quality?: CoinQualitySettings;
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

/* ------------------------ active-house accent light ------------------------ */

interface ActiveHouseLightProps {
  houses: readonly BuiltHouse[];
  activeHouseId: HouseId | null;
  quality: CoinQualitySettings;
}

/**
 * One shared, shadowless accent light marks the active house. It glides from
 * the previous house to the new one on turn changes (smooth positional, colour
 * and intensity damping) and fades out when no house is active. Resting frames
 * request nothing, so it never forces a continuous render loop.
 */
function ActiveHouseLight({ houses, activeHouseId, quality }: ActiveHouseLightProps) {
  const lightRef = useRef<PointLight>(null);
  const invalidate = useThree((state) => state.invalidate);
  const activeHouse = activeHouseId
    ? houses.find((house) => house.houseId === activeHouseId) ?? null
    : null;
  const enabled = quality.tier !== "low" && activeHouse !== null;

  const targetX = enabled && activeHouse ? activeHouse.transform.position[0] : 0;
  const targetY = enabled && activeHouse ? activeHouse.transform.height * 0.82 : 0;
  const targetZ = enabled && activeHouse ? activeHouse.transform.position[2] : 0;
  const targetIntensity =
    enabled && activeHouse
      ? quality.tier === "high"
        ? 0.045
        : 0.028
      : 0;
  const targetColor = useMemo(
    () =>
      new Color(
        enabled && activeHouseId
          ? BOARD_HOUSE_COLOURS[activeHouseId]
          : "#ffffff",
      ),
    [activeHouseId, enabled],
  );

  const initialisedRef = useRef(false);
  const posRef = useRef(new Vector3(targetX, targetY, targetZ));
  const colorRef = useRef(new Color().copy(targetColor));
  const intensityRef = useRef(targetIntensity);
  const targetRef = useRef({
    x: targetX,
    y: targetY,
    z: targetZ,
    intensity: targetIntensity,
    color: targetColor,
  });
  targetRef.current = {
    x: targetX,
    y: targetY,
    z: targetZ,
    intensity: targetIntensity,
    color: targetColor,
  };

  const apply = () => {
    const light = lightRef.current;
    if (!light) return;
    light.position.copy(posRef.current);
    light.color.copy(colorRef.current);
    light.intensity = intensityRef.current;
  };

  useLayoutEffect(() => {
    if (quality.reducedMotion || !initialisedRef.current) {
      posRef.current.set(targetX, targetY, targetZ);
      colorRef.current.copy(targetColor);
      intensityRef.current = targetIntensity;
      initialisedRef.current = true;
    }
    apply();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate, quality.reducedMotion, targetColor, targetIntensity, targetX, targetY, targetZ]);

  useFrame((_state, delta) => {
    if (quality.reducedMotion) return;
    const target = targetRef.current;
    const dt = Math.min(0.1, Math.max(0, delta));
    let moving = false;

    const nextX = smoothDamp(posRef.current.x, target.x, 5.5, dt);
    const nextY = smoothDamp(posRef.current.y, target.y, 5.5, dt);
    const nextZ = smoothDamp(posRef.current.z, target.z, 5.5, dt);
    if (
      !isNearlyEqual(nextX, target.x, 0.002) ||
      !isNearlyEqual(nextY, target.y, 0.002) ||
      !isNearlyEqual(nextZ, target.z, 0.002)
    ) {
      moving = true;
    }
    posRef.current.set(
      isNearlyEqual(nextX, target.x, 0.002) ? target.x : nextX,
      isNearlyEqual(nextY, target.y, 0.002) ? target.y : nextY,
      isNearlyEqual(nextZ, target.z, 0.002) ? target.z : nextZ,
    );

    const nextIntensity = smoothDamp(intensityRef.current, target.intensity, 5.5, dt);
    if (!isNearlyEqual(nextIntensity, target.intensity, 0.0008)) {
      moving = true;
      intensityRef.current = nextIntensity;
    } else {
      intensityRef.current = target.intensity;
    }

    const colorBlend = 1 - Math.exp(-5.5 * dt);
    const colorDelta =
      Math.abs(colorRef.current.r - target.color.r) +
      Math.abs(colorRef.current.g - target.color.g) +
      Math.abs(colorRef.current.b - target.color.b);
    if (colorDelta > 0.004) {
      colorRef.current.lerp(target.color, colorBlend);
      moving = true;
    } else {
      colorRef.current.copy(target.color);
    }

    if (!moving) return;
    apply();
    invalidate();
  });

  return (
    <pointLight
      ref={lightRef}
      name="active-house-accent-light"
      color="#ffffff"
      intensity={0}
      distance={1}
      decay={2}
      castShadow={false}
    />
  );
}

/* --------------------------- ambient frame clock --------------------------- */

/**
 * Drives ambient particle/rainbow motion at a tier-controlled refresh rate
 * without forcing a permanent 60fps loop over the whole scene. The scene stays
 * on R3F's demand frameloop; this only asks for a frame every ~33-42ms, and
 * pauses requests while the tab is hidden.
 */
function AmbientClock({ fps, enabled }: { fps: number; enabled: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (!enabled || fps <= 0 || typeof window === "undefined") return undefined;
    const interval = 1000 / fps;
    let disposed = false;
    let timer: number | null = null;
    const schedule = () => {
      if (disposed) return;
      timer = window.setTimeout(() => {
        if (disposed) return;
        if (typeof document === "undefined" || document.visibilityState !== "hidden") {
          invalidate();
        }
        schedule();
      }, interval);
    };
    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "hidden") {
        invalidate();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    schedule();
    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled, fps, invalidate]);
  return null;
}

/* ------------------------------- scene part -------------------------------- */

function constructHouse(
  entry: ResolvedHouse,
  settings: CoinQualitySettings,
  textures: MiniatureBumpTextures,
): BuiltHouse {
  const { houseId, config, transform, layout } = entry;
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
  const materials = createHouseMiniatureMaterials(config, textures, biomeMaps, settings);
  return { houseId, config, transform, layout, parts, materials, textures: biomeTextures };
}

function disposeHouses(houses: readonly BuiltHouse[]): void {
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  for (const house of houses) {
    for (const part of house.parts) part.geometry.dispose();
    for (const material of Object.values(house.materials)) materials.add(material);
    for (const texture of house.textures) textures.add(texture);
  }
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}

export default function HouseEnvironment3D({
  projection,
  rotationDegrees = 0,
  activeHouseId = null,
  houseFlashes,
  quality,
}: HouseEnvironment3DProps) {
  const rotation = normalizeDegrees(rotationDegrees);
  const fallbackQuality = useMemo(
    () =>
      resolveCoinQualitySettings(detectCoinQualityTier(), prefersReducedMotion()),
    [],
  );
  const settings = quality ?? fallbackQuality;
  const reducedMotion = settings.reducedMotion;
  const textures = useMemo(
    () => (settings.bumpMaps ? createBumpTextures() : {}),
    [settings.bumpMaps],
  );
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

  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const [built, setBuilt] = useState<BuiltHouse[]>([]);
  const builtRef = useRef<BuiltHouse[]>([]);

  // Build the six procedural dioramas one at a time while idle. Generating
  // all merged geometry, terrain canvases and materials in one synchronous
  // pass was the main source of the multi-second board-open stall; now the
  // board (and first house) appear immediately and the rest fill in
  // progressively without blocking interaction frames.
  useEffect(() => {
    let cancelled = false;
    let cancelScheduled: (() => void) | null = null;
    disposeHouses(builtRef.current);
    builtRef.current = [];
    setBuilt((current) => (current.length === 0 ? current : []));
    const queue = [...resolved];
    const buildNext = () => {
      if (cancelled) return;
      const next = queue.shift();
      if (!next) return;
      const house = constructHouse(next, settings, textures);
      if (cancelled) {
        disposeHouses([house]);
        return;
      }
      builtRef.current = [...builtRef.current, house];
      setBuilt(builtRef.current);
      if (queue.length > 0) {
        cancelScheduled = scheduleIdleTask(buildNext, 120);
      }
    };
    if (queue.length > 0) {
      cancelScheduled = scheduleIdleTask(buildNext, 120);
    }
    return () => {
      cancelled = true;
      cancelScheduled?.();
      disposeHouses(builtRef.current);
      builtRef.current = [];
    };
  }, [resolved, settings, textures]);

  // A newly mounted house changes the shadow casters: refresh the cached map
  // once after React commits the new meshes.
  useEffect(() => {
    if (built.length === 0) return;
    if (gl.shadowMap.enabled) gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [built, gl, invalidate]);

  return (
    <>
      <AmbientClock
        fps={settings.ambientFps}
        enabled={
          settings.ambientMotion &&
          settings.ambientFps > 0 &&
          !reducedMotion &&
          built.length > 0
        }
      />
      <ActiveHouseLight
        houses={built}
        activeHouseId={activeHouseId}
        quality={settings}
      />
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
                // Diorama props never cast shadows outside the terrain: they
                // previously spilled dark blobs onto cells/wood. Coin actors
                // still cast onto the terrain, which receives them directly.
                castShadow={false}
                receiveShadow={settings.shadowMapEnabled}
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
          {settings.ambientParticles > 0 && (
            <HouseAmbientEffects3D
              houseId={house.houseId}
              layout={house.layout}
              dims={{
                width: house.transform.width,
                depth: house.transform.depth,
                height: house.transform.height,
                unit: house.transform.unit,
              }}
              particleFactor={settings.ambientParticles}
              animate={settings.ambientMotion && !reducedMotion}
              reduced={reducedMotion}
            />
          )}
        </group>
      ))}
    </>
  );
}
