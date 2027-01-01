/* Premium detail layer for each house: a controlled beacon glow over the
 * centrepiece (readable from across the table) and a house-coloured rim that
 * traces the wedge edge so the six worlds read as one arena.
 *
 * Play-state reactivity is smooth and self-terminating: changing turns damps
 * the house's active brightness over a short transition, and a capture/finish
 * flash animates for its ~1.4s window then stops. At rest the beacon is a calm
 * static glow and requests no further frames, keeping the scene demand-driven
 * (no constant flashing). Reduced motion shows only a static turn-aware bump. */

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  LineBasicMaterial,
  type Sprite as SpriteObject,
  SpriteMaterial,
  Vector3,
} from "three";
import { BOARD_HOUSE_COLOURS } from "@/features/game/board/boardPalette";
import type { HouseId } from "@/types";
import { polygonCentroid } from "../environment/houseAmbientEffects";
import {
  beaconRestBrightness,
  flashIntensity,
  wallNowMs,
  type HouseFlashEvent,
} from "../environment/houseActivity";
import type { HouseBiomeLayout, MiniatureDimensions } from "../environment/houseMiniatureTypes";
import { isNearlyEqual, smoothDamp } from "../utils/coinVisualEffects";

interface HouseBeacon3DProps {
  houseId: HouseId;
  layout: HouseBiomeLayout;
  dims: MiniatureDimensions;
  reduced: boolean;
  /** Whether it is currently this house's turn to act. */
  isActiveTurn: boolean;
  /** The most recent capture/finish event targeting this house, if any. */
  flash: HouseFlashEvent | null;
}

/** Resting opacity of the beacon halo (inactive / active). */
const BEACON_INACTIVE_OPACITY = 0.58;
const BEACON_ACTIVE_OPACITY = 0.86;
/** Halo diameter as a fraction of the miniature width. */
const BEACON_SIZE_FACTOR = 0.68;
/** Height of the halo centre as a fraction of the silhouette height: above the
 * roofline, so it reads as a column of light over the citadel rather than a
 * glow buried behind the model (and occluded by it) partway up. */
const BEACON_HEIGHT_FACTOR = 1.08;
/** How far a flash swells the beacon/rim, as an extra scale multiplier at peak. */
const FLASH_SCALE_BOOST: Record<HouseFlashEvent["kind"], number> = {
  capture: 0.4,
  finish: 0.85,
};
const FLASH_TINT: Record<HouseFlashEvent["kind"], Color> = {
  capture: new Color("#ff3b3b"),
  finish: new Color("#fff2c2"),
};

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

export default function HouseBeacon3D({
  houseId,
  layout,
  dims,
  reduced,
  isActiveTurn,
  flash,
}: HouseBeacon3DProps) {
  const invalidate = useThree((state) => state.invalidate);
  const accent = BOARD_HOUSE_COLOURS[houseId];
  const baseColor = useMemo(() => new Color(accent), [accent]);
  const workingColor = useMemo(() => new Color(), []);
  const centroid = useMemo(() => polygonCentroid(layout.polygon), [layout.polygon]);
  const spriteRef = useRef<SpriteObject>(null);

  // Tracks the flash currently playing against real time, independent of the
  // (demand-driven) render clock, so its timing is correct even across a
  // frame-skipped idle period.
  const activeFlashRef = useRef<{ kind: HouseFlashEvent["kind"]; startedAt: number } | null>(null);
  const activeWeightRef = useRef(isActiveTurn ? 1 : 0);
  const activeTargetRef = useRef(isActiveTurn ? 1 : 0);
  activeTargetRef.current = isActiveTurn ? 1 : 0;

  // A sprite always faces the camera, so the beacon reads as a glow from
  // every viewing angle instead of a flat decal baked to one orientation.
  const beacon = useMemo(() => {
    const texture = createGlowTexture();
    const size = dims.width * BEACON_SIZE_FACTOR;
    const material = new SpriteMaterial({
      color: accent,
      map: texture,
      transparent: true,
      opacity: BEACON_INACTIVE_OPACITY,
      depthWrite: false,
      // A stylized aura, not a physical object: always visible above the
      // citadel instead of being clipped by whichever prop sits nearest camera.
      depthTest: false,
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

  useEffect(
    () => () => {
      beacon.material.dispose();
      beacon.texture?.dispose();
      rim.geometry.dispose();
      rim.material.dispose();
    },
    [beacon, rim],
  );

  useEffect(() => {
    if (flash && !reduced) {
      activeFlashRef.current = { kind: flash.kind, startedAt: wallNowMs() };
      invalidate();
    }
  }, [flash, invalidate, reduced]);

  const applyVisual = (weight: number, flashIntensityValue: number, flashKind: HouseFlashEvent["kind"] | null) => {
    // Continuous 1 -> 1.35 brightness lift so crossing the midpoint of a turn
    // transition never pops; endpoints match beaconRestBrightness().
    const rest = 1 + 0.35 * weight;
    const baseOpacity = BEACON_INACTIVE_OPACITY + (BEACON_ACTIVE_OPACITY - BEACON_INACTIVE_OPACITY) * weight;
    let opacity = baseOpacity * (0.92 + weight * 0.08);
    let scale = beacon.size * (1 + weight * 0.12);
    workingColor.copy(baseColor);
    let rimOpacity = 0.55 + weight * 0.3;

    if (flashKind && flashIntensityValue > 0) {
      opacity += flashIntensityValue * 0.85;
      scale = beacon.size * (1 + weight * 0.12 + flashIntensityValue * FLASH_SCALE_BOOST[flashKind]);
      workingColor.lerp(FLASH_TINT[flashKind], flashIntensityValue * 0.85);
      rimOpacity = Math.min(1, rimOpacity + flashIntensityValue * 0.45);
    }
    // Keep a tiny resting brightness influence so inactive houses stay calm.
    opacity *= 0.96 + (rest - 1) * 0.1;

    beacon.material.opacity = Math.min(1, opacity);
    beacon.material.color.copy(workingColor);
    rim.material.opacity = Math.min(1, rimOpacity);
    rim.material.color.copy(workingColor);
    if (spriteRef.current) spriteRef.current.scale.setScalar(scale);
  };

  // Static / mount paint: sets the current visual immediately (no start-up
  // animation) and lets reduced-motion users see a calm turn-aware beacon.
  useLayoutEffect(() => {
    if (reduced) {
      activeWeightRef.current = activeTargetRef.current;
      const rest = beaconRestBrightness(isActiveTurn);
      beacon.material.opacity = (isActiveTurn ? BEACON_ACTIVE_OPACITY : BEACON_INACTIVE_OPACITY) * rest * 0.78;
      beacon.material.color.copy(baseColor);
      rim.material.opacity = 0.85 * rest * 0.8;
      rim.material.color.copy(baseColor);
      if (spriteRef.current) {
        spriteRef.current.scale.setScalar(beacon.size * (isActiveTurn ? 1.12 : 1));
      }
      invalidate();
      return;
    }
    applyVisual(activeWeightRef.current, 0, null);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseColor, beacon, invalidate, isActiveTurn, reduced, rim]);

  useFrame((_state: RootState, delta) => {
    if (reduced) return;

    let needsAnotherFrame = false;
    const dt = Math.min(0.1, Math.max(0, delta));
    const target = activeTargetRef.current;
    let weight = activeWeightRef.current;
    if (!isNearlyEqual(weight, target, 0.0015)) {
      weight = smoothDamp(weight, target, 6.5, dt);
      if (isNearlyEqual(weight, target, 0.0015)) weight = target;
      activeWeightRef.current = weight;
      needsAnotherFrame = true;
    }

    let intensity = 0;
    let flashKind: HouseFlashEvent["kind"] | null = null;
    const playing = activeFlashRef.current;
    if (playing) {
      const elapsed = wallNowMs() - playing.startedAt;
      intensity = flashIntensity(elapsed);
      if (intensity <= 0) {
        activeFlashRef.current = null;
      } else {
        flashKind = playing.kind;
        needsAnotherFrame = true;
      }
    }

    // On a demand-rendered idle frame where neither the turn transition nor a
    // flash is active, there is nothing to animate; skip redundant work.
    if (!needsAnotherFrame && !playing) return;

    applyVisual(weight, intensity, flashKind);
    invalidate();
  });

  return (
    <group name={`house-beacon-${houseId}`}>
      <sprite
        ref={spriteRef}
        material={beacon.material}
        scale={[beacon.size, beacon.size, 1]}
        position={[centroid.x, dims.height * BEACON_HEIGHT_FACTOR, centroid.z]}
        renderOrder={10}
      />
      <lineLoop geometry={rim.geometry} material={rim.material} />
    </group>
  );
}
