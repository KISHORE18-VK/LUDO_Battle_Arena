/* Premium detail layer for each house: a slow-breathing beacon glow over the
 * centrepiece (readable from across the table) and a house-coloured rim that
 * traces the wedge edge so the six worlds read as one arena.
 *
 * Both are drawn in the house's own group, so they inherit its position, yaw
 * and local ground plane. The reduced-motion path freezes the breathing. */

import { useEffect, useLayoutEffect, useMemo } from "react";
import { useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  LineBasicMaterial,
  LineLoop,
  SpriteMaterial,
  Vector3,
} from "three";
import { BOARD_HOUSE_COLOURS } from "@/features/game/board/boardPalette";
import type { HouseId } from "@/types";
import { polygonCentroid } from "../environment/houseAmbientEffects";
import type { HouseBiomeLayout, MiniatureDimensions } from "../environment/houseMiniatureTypes";

interface HouseBeacon3DProps {
  houseId: HouseId;
  layout: HouseBiomeLayout;
  dims: MiniatureDimensions;
  reduced: boolean;
}

/** Breathing range of the beacon halo, in opacity. */
const BEACON_MIN_OPACITY = 0.45;
const BEACON_MAX_OPACITY = 0.85;
/** Halo diameter as a fraction of the miniature width. */
const BEACON_SIZE_FACTOR = 0.9;
/** Height of the halo centre as a fraction of the silhouette height. */
const BEACON_HEIGHT_FACTOR = 0.62;

/** Soft radial falloff, white so the house colour tints it through the material. */
function createGlowTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const c = size / 2;
  const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.25, "rgba(255,255,255,0.55)");
  gradient.addColorStop(0.6, "rgba(255,255,255,0.12)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

export default function HouseBeacon3D({ houseId, layout, dims, reduced }: HouseBeacon3DProps) {
  const invalidate = useThree((state) => state.invalidate);
  const accent = BOARD_HOUSE_COLOURS[houseId];
  const centroid = useMemo(() => polygonCentroid(layout.polygon), [layout.polygon]);

  // A sprite always faces the camera, so the beacon reads as a glow from
  // every viewing angle instead of a flat decal baked to one orientation.
  const beacon = useMemo(() => {
    const texture = createGlowTexture();
    const size = dims.width * BEACON_SIZE_FACTOR;
    const material = new SpriteMaterial({
      color: accent,
      map: texture,
      transparent: true,
      opacity: BEACON_MAX_OPACITY,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    return { material, texture, size };
  }, [accent, dims.width]);

  const rim = useMemo(() => {
    const points = layout.polygon.map((point) => new Vector3(point.x, dims.height * 0.01, point.z));
    const geometry = new BufferGeometry().setFromPoints(points);
    const material = new LineBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    return { geometry, material };
  }, [accent, dims.height, layout.polygon]);

  useLayoutEffect(() => {
    invalidate();
  }, [invalidate]);

  useEffect(
    () => () => {
      beacon.material.dispose();
      beacon.texture?.dispose();
      rim.geometry.dispose();
      rim.material.dispose();
    },
    [beacon, rim],
  );

  useFrame((state: RootState) => {
    if (reduced) return;
    const wave = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 1.2);
    beacon.material.opacity = BEACON_MIN_OPACITY + (BEACON_MAX_OPACITY - BEACON_MIN_OPACITY) * wave;
    state.invalidate();
  });

  return (
    <group name={`house-beacon-${houseId}`}>
      <sprite
        material={beacon.material}
        scale={[beacon.size, beacon.size, 1]}
        position={[centroid.x, dims.height * BEACON_HEIGHT_FACTOR, centroid.z]}
      />
      <lineLoop geometry={rim.geometry} material={rim.material} />
    </group>
  );
}
