/* Premium detail layer for each house: a breathing beacon glow over the
 * centrepiece (readable from across the table) and a house-coloured rim that
 * traces the wedge edge so the six worlds read as one arena.
 *
 * Both react to play state: the active house's beacon pulses faster and
 * brighter, a capture punches the beacon and rim toward red and briefly
 * swells them (a shockwave through that house), and a finish flares both
 * toward white-gold. All of it is layered on top of the same resting glow,
 * so a house with no events still reads calmly.
 *
 * Both are drawn in the house's own group, so they inherit its position, yaw
 * and local ground plane. The reduced-motion path freezes the breathing and
 * skips the flash animation, showing only a static turn-brightness bump. */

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
  beaconPulseSpeed,
  beaconRestBrightness,
  flashIntensity,
  wallNowMs,
  type HouseFlashEvent,
} from "../environment/houseActivity";
import type { HouseBiomeLayout, MiniatureDimensions } from "../environment/houseMiniatureTypes";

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

/** Breathing range of the beacon halo, in opacity. */
const BEACON_MIN_OPACITY = 0.45;
const BEACON_MAX_OPACITY = 0.85;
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
  useEffect(() => {
    if (flash) activeFlashRef.current = { kind: flash.kind, startedAt: wallNowMs() };
  }, [flash]);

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

  // Reduced motion: a single static, turn-aware brightness bump — no
  // breathing, no flash animation — set once per relevant prop change.
  useLayoutEffect(() => {
    if (!reduced) return;
    const restBrightness = beaconRestBrightness(isActiveTurn);
    beacon.material.opacity = BEACON_MAX_OPACITY * restBrightness;
    beacon.material.color.copy(baseColor);
    rim.material.opacity = 0.85 * restBrightness;
    rim.material.color.copy(baseColor);
    if (spriteRef.current) spriteRef.current.scale.setScalar(beacon.size);
  }, [reduced, isActiveTurn, baseColor, beacon, rim]);

  useFrame((state: RootState) => {
    if (reduced) return;

    const pulseSpeed = beaconPulseSpeed(isActiveTurn);
    const restBrightness = beaconRestBrightness(isActiveTurn);
    const wave = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 1.2 * pulseSpeed);
    let opacity = (BEACON_MIN_OPACITY + (BEACON_MAX_OPACITY - BEACON_MIN_OPACITY) * wave) * restBrightness;
    let scale = beacon.size;
    workingColor.copy(baseColor);

    const playing = activeFlashRef.current;
    let flashing = false;
    if (playing) {
      const elapsed = wallNowMs() - playing.startedAt;
      const intensity = flashIntensity(elapsed);
      if (intensity <= 0) {
        activeFlashRef.current = null;
      } else {
        flashing = true;
        opacity += intensity * 0.9;
        scale = beacon.size * (1 + intensity * FLASH_SCALE_BOOST[playing.kind]);
        workingColor.lerp(FLASH_TINT[playing.kind], intensity * 0.85);
        rim.material.opacity = Math.min(1, 0.85 + intensity * 0.5);
        rim.material.color.copy(workingColor);
      }
    }
    if (!flashing) {
      rim.material.opacity = 0.85;
      rim.material.color.copy(baseColor);
    }

    beacon.material.opacity = Math.min(1, opacity);
    beacon.material.color.copy(workingColor);
    if (spriteRef.current) spriteRef.current.scale.setScalar(scale);
    state.invalidate();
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
