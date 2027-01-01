/* R3F layer for the per-house ambient effects defined in
 * environment/houseAmbientEffects.ts. Renders one THREE.Points system per
 * emitter (blossoms, embers, snow, ...) plus Valkyrie's rainbow arc. All motion
 * maths lives in the pure module; this file only uploads buffers on rendered
 * frames.
 *
 * Quality-gated and demand-friendly: low tier renders nothing, medium tier
 * keeps a reduced particle count, high tier renders the full set. This layer
 * never invalidates on its own; HouseEnvironment3D's throttled ambient clock
 * requests frames at the tier's ambientFps (paused for reduced motion/hidden
 * tabs), so the particles flow smoothly without a permanent 60fps loop. Lives
 * inside the house's own group, so effects share the miniature's position, yaw
 * and local ground plane. Respects prefers-reduced-motion by freezing at t = 0. */

import { useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  MeshBasicMaterial,
  NormalBlending,
  PointsMaterial,
  TorusGeometry,
  type Texture,
} from "three";
import type { HouseId } from "@/types";
import {
  AMBIENT_EFFECTS,
  particleBrightness,
  particlePosition,
  polygonCentroid,
  rainbowOpacity,
  seedEmitterParticles,
  type AmbientEmitterSpec,
  type AmbientParticleSeed,
  type AmbientSprite,
} from "../environment/houseAmbientEffects";
import type { HouseBiomeLayout, MiniatureDimensions } from "../environment/houseMiniatureTypes";

/** Miniature footprints are only a fraction of a world unit, so effect scale is tuned relative to them.
 * Pushed higher than it looks like it should need: at board zoom a "correctly" sized mote reads as noise. */
const POINT_SIZE_SCALE = 7;
const RAINBOW_RADIUS_FACTOR = 0.78;

interface HouseAmbientEffects3DProps {
  houseId: HouseId;
  layout: HouseBiomeLayout;
  dims: MiniatureDimensions;
  /** 0..1 particle density multiplier from the quality tier (0 = off). */
  particleFactor?: number;
  /** Whether particles advance on rendered frames (false for reduced motion). */
  animate?: boolean;
  reduced?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ------------------------------ sprite textures ----------------------------- */

/** White, alpha-only sprites: the per-particle vertex colour supplies the tint. */
function createSpriteTexture(sprite: AmbientSprite): Texture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  if (sprite === "dot") {
    const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
    glow.addColorStop(0, "rgba(255,255,255,1)");
    glow.addColorStop(0.4, "rgba(255,255,255,0.7)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  } else if (sprite === "petal") {
    ctx.save();
    ctx.translate(c, c);
    ctx.scale(0.5, 1);
    const petal = ctx.createRadialGradient(0, 0, 0, 0, 0, c);
    petal.addColorStop(0, "rgba(255,255,255,1)");
    petal.addColorStop(0.7, "rgba(255,255,255,0.9)");
    petal.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = petal;
    ctx.beginPath();
    ctx.arc(0, 0, c, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (sprite === "flake") {
    ctx.strokeStyle = "rgba(255,255,255,1)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let arm = 0; arm < 6; arm += 1) {
      const angle = (arm / 6) * Math.PI * 2;
      const tipX = c + Math.cos(angle) * c * 0.85;
      const tipY = c + Math.sin(angle) * c * 0.85;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      const branchX = c + Math.cos(angle) * c * 0.5;
      const branchY = c + Math.sin(angle) * c * 0.5;
      for (const side of [-0.6, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(branchX, branchY);
        ctx.lineTo(branchX + Math.cos(angle + side) * c * 0.22, branchY + Math.sin(angle + side) * c * 0.22);
        ctx.stroke();
      }
    }
  } else {
    // Four-point sparkle: a soft core crossed by thin horizontal and vertical rays.
    const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.35);
    core.addColorStop(0, "rgba(255,255,255,1)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, size, size);
    const vertical = ctx.createLinearGradient(0, 0, 0, size);
    vertical.addColorStop(0, "rgba(255,255,255,0)");
    vertical.addColorStop(0.5, "rgba(255,255,255,1)");
    vertical.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = vertical;
    ctx.fillRect(c - 1.5, 0, 3, size);
    const horizontal = ctx.createLinearGradient(0, 0, size, 0);
    horizontal.addColorStop(0, "rgba(255,255,255,0)");
    horizontal.addColorStop(0.5, "rgba(255,255,255,1)");
    horizontal.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = horizontal;
    ctx.fillRect(0, c - 1.5, size, 3);
  }
  return new CanvasTexture(canvas);
}

/* ------------------------------ particle system ----------------------------- */

interface AmbientEmitterProps {
  emitter: AmbientEmitterSpec;
  seeds: readonly AmbientParticleSeed[];
  dims: MiniatureDimensions;
  reduced: boolean;
  animate: boolean;
}

function AmbientEmitter({ emitter, seeds, dims, reduced, animate }: AmbientEmitterProps) {
  const invalidate = useThree((state) => state.invalidate);
  const palette = useMemo(() => emitter.colors.map((hex) => new Color(hex)), [emitter.colors]);

  const system = useMemo(() => {
    const geometry = new BufferGeometry();
    const positions = new BufferAttribute(new Float32Array(seeds.length * 3), 3).setUsage(DynamicDrawUsage);
    const colours = new BufferAttribute(new Float32Array(seeds.length * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", positions);
    geometry.setAttribute("color", colours);
    const map = createSpriteTexture(emitter.sprite);
    const material = new PointsMaterial({
      // Spec sizes are fractions of the width; the scale factor keeps motes legible at board zoom.
      size: emitter.size * dims.width * POINT_SIZE_SCALE,
      sizeAttenuation: true,
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: emitter.blending === "additive" ? AdditiveBlending : NormalBlending,
    });
    return { geometry, material, positions, colours };
  }, [dims.width, emitter.blending, emitter.size, emitter.sprite, seeds.length]);

  const applyFrame = useCallback(
    (t: number) => {
      seeds.forEach((seed, index) => {
        const [x, y, z] = particlePosition(emitter, seed, t, dims);
        system.positions.setXYZ(index, x, y, z);
        const base = palette[seed.colorIndex] ?? palette[0];
        const brightness = particleBrightness(emitter, seed, t);
        if (base) system.colours.setXYZ(index, base.r * brightness, base.g * brightness, base.b * brightness);
      });
      system.positions.needsUpdate = true;
      system.colours.needsUpdate = true;
    },
    [dims, emitter, palette, seeds, system],
  );

  // Paint the t = 0 frame up front so reduced-motion users and resting scenes
  // still see the ambient motes.
  useLayoutEffect(() => {
    applyFrame(0);
    invalidate();
  }, [applyFrame, invalidate]);

  useEffect(
    () => () => {
      system.geometry.dispose();
      system.material.map?.dispose();
      system.material.dispose();
    },
    [system],
  );

  // Advance only on frames already being rendered for gameplay/effects; never
  // self-invalidate, so ambient motes do not force a permanent 60fps loop.
  useFrame((state: RootState) => {
    if (reduced || !animate) return;
    applyFrame(state.clock.elapsedTime);
  });

  return <points geometry={system.geometry} material={system.material} />;
}

/* --------------------------------- rainbow ---------------------------------- */

interface RainbowProps {
  bands: readonly string[];
  centre: { readonly x: number; readonly z: number };
  radius: number;
  reduced: boolean;
  animate: boolean;
}

/** Concentric half-torus bands standing on the ground, facing the camera. */
function Rainbow({ bands, centre, radius, reduced, animate }: RainbowProps) {
  const meshes = useMemo(() => {
    // A thin ring reads as a wire at board zoom; a bold band reads as a rainbow.
    const tube = radius * 0.05;
    return bands.map((hex, index) => {
      const geometry = new TorusGeometry(radius - index * tube * 2.05, tube, 10, 72, Math.PI);
      const material = new MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: rainbowOpacity(0),
        depthWrite: false,
        side: DoubleSide,
      });
      return { geometry, material };
    });
  }, [bands, radius]);

  useEffect(
    () => () => {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
    [meshes],
  );

  useFrame((state: RootState) => {
    if (reduced || !animate) return;
    const opacity = rainbowOpacity(state.clock.elapsedTime);
    for (const mesh of meshes) mesh.material.opacity = opacity;
  });

  return (
    <group position={[centre.x, 0, centre.z]}>
      {meshes.map((mesh, index) => (
        <mesh key={index} geometry={mesh.geometry} material={mesh.material} />
      ))}
    </group>
  );
}

/* ---------------------------------- entry ----------------------------------- */

/** Ambient effects for one house, rendered inside that house's miniature group. */
export default function HouseAmbientEffects3D({
  houseId,
  layout,
  dims,
  particleFactor = 1,
  animate = true,
  reduced: reducedProp,
}: HouseAmbientEffects3DProps) {
  const spec = AMBIENT_EFFECTS[houseId];
  const fallbackReduced = useMemo(prefersReducedMotion, []);
  const reduced = reducedProp ?? fallbackReduced;
  const factor = Math.max(0, Math.min(1, particleFactor));
  const active = factor > 0 && !reduced;

  const seeded = useMemo(() => {
    if (factor <= 0) return [];
    return spec.emitters
      .map((emitter, index) => {
        const all = seedEmitterParticles(emitter, layout, houseSeed(houseId) + index * 101);
        const count = Math.max(1, Math.round(all.length * factor));
        return { emitter, seeds: all.slice(0, count) };
      })
      .filter((entry) => entry.seeds.length > 0);
  }, [factor, houseId, layout, spec.emitters]);

  const rainbowCentre = useMemo(() => {
    const centroid = polygonCentroid(layout.polygon);
    // Pushed toward the camera side so the arc is not hidden behind the centrepiece.
    return { x: centroid.x, z: centroid.z + dims.depth * 0.12 };
  }, [dims.depth, layout.polygon]);

  if (!active) return null;

  return (
    <group name={`house-ambient-${houseId}`}>
      {seeded.map(({ emitter, seeds }, index) => (
        <AmbientEmitter
          key={index}
          emitter={emitter}
          seeds={seeds}
          dims={dims}
          reduced={reduced}
          animate={animate}
        />
      ))}
      {spec.rainbow && (
        <Rainbow
          bands={spec.rainbow}
          centre={rainbowCentre}
          radius={Math.min(dims.width, dims.depth) * RAINBOW_RADIUS_FACTOR}
          reduced={reduced}
          animate={animate}
        />
      )}
    </group>
  );
}

function houseSeed(houseId: HouseId): number {
  let hash = 17;
  for (const char of houseId) hash = (hash * 31 + char.charCodeAt(0)) % 2147483647;
  return hash;
}
