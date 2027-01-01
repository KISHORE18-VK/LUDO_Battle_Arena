/* Ground-level selection/movable/finished ring plus a soft circular underglow
 * around the 3D miniature's pedestal.
 *
 * Kept subtle and flat on the board plane so it reads like a tabletop glow
 * around the pedestal rather than a flat token. The SVG token halo remains as
 * the DOM interaction hook; this is part of the 3D presentation. Inactive
 * tokens render nothing here, so only eligible/selected/finished tokens draw
 * attention. Emphasis damps in and out over rendered frames and stops
 * invalidating once settled; reduced motion snaps straight to the target. */

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, DoubleSide, type MeshBasicMaterial, type Texture } from "three";
import { COIN_LAYOUT } from "../constants/coinAnimationConfig";
import { isNearlyEqual, smoothDamp } from "../utils/coinVisualEffects";

export interface CoinSelectionEffectProps {
  colourHex: string;
  movable?: boolean;
  selected?: boolean;
  finished?: boolean;
  /** Per-token display scale from the layout (defaults to full size). */
  scale?: number;
  /** Additive underglow layer (disabled on low tier). */
  underglow?: boolean;
  /** Soft radial texture for the additive underglow disc. */
  glowTexture?: Texture | null;
  /** Snap emphasis changes instead of animating them. */
  reducedMotion?: boolean;
}

export default function CoinSelectionEffect({
  colourHex,
  movable = false,
  selected = false,
  finished = false,
  scale = 1,
  underglow = false,
  glowTexture = null,
  reducedMotion = false,
}: CoinSelectionEffectProps) {
  const invalidate = useThree((state) => state.invalidate);
  const showSelection = movable || selected;
  const active = showSelection || finished;
  const targetEmphasis = active ? 1 : 0;

  const emphasisRef = useRef(targetEmphasis);
  const targetRef = useRef(targetEmphasis);
  targetRef.current = targetEmphasis;
  const [rendered, setRendered] = useState(active);

  const underglowMaterialRef = useRef<MeshBasicMaterial>(null);
  const ringMaterialRef = useRef<MeshBasicMaterial>(null);

  // Keep the last active style while fading out, so deselecting a token fades
  // its selected halo instead of popping to the resting/movable palette.
  const styleRef = useRef({ selected, finished });
  if (active) styleRef.current = { selected, finished };
  const displaySelected = styleRef.current.selected;
  const displayFinished = styleRef.current.finished;

  const inner = displayFinished
    ? COIN_LAYOUT.finishedRingInner
    : COIN_LAYOUT.selectionRingInner;
  const outer = displayFinished
    ? COIN_LAYOUT.finishedRingOuter
    : COIN_LAYOUT.selectionRingOuter;
  const colour = displaySelected
    ? "#ffe9b0"
    : displayFinished
      ? "#f7d67a"
      : colourHex;
  const baseRingOpacity = displaySelected ? 0.95 : displayFinished ? 0.8 : 0.68;
  const underglowColour = displayFinished ? "#f7d67a" : colourHex;
  const baseUnderglowOpacity = displaySelected ? 0.58 : displayFinished ? 0.4 : 0.32;
  const visible = active || rendered;
  const showUnderglow = underglow && visible && glowTexture !== null;
  const glowDiameter = COIN_LAYOUT.pedestalRadius * COIN_LAYOUT.underglowScale * 2.4;

  const applyEmphasis = (emphasis: number) => {
    const ring = ringMaterialRef.current;
    if (ring) ring.opacity = baseRingOpacity * emphasis;
    const glow = underglowMaterialRef.current;
    if (glow) glow.opacity = baseUnderglowOpacity * emphasis;
  };

  useLayoutEffect(() => {
    if (active && !rendered) setRendered(true);
    if (reducedMotion || !rendered) {
      if (targetEmphasis > 0) emphasisRef.current = targetEmphasis;
    }
    applyEmphasis(emphasisRef.current);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, invalidate, reducedMotion, rendered, targetEmphasis]);

  useFrame((_, delta) => {
    if (!rendered) return;
    const target = targetRef.current;
    const current = emphasisRef.current;

    if (reducedMotion) {
      if (!isNearlyEqual(current, target, 0.0005)) {
        emphasisRef.current = target;
        applyEmphasis(target);
        invalidate();
      }
      if (target <= 0 && current === 0) {
        setRendered(false);
        invalidate();
      }
      return;
    }

    if (isNearlyEqual(current, target, 0.0015)) {
      if (current !== target) {
        emphasisRef.current = target;
        applyEmphasis(target);
        invalidate();
      }
      if (target <= 0) setRendered(false);
      return;
    }

    const dt = Math.min(0.1, Math.max(0, delta));
    let next = smoothDamp(current, target, 14, dt);
    if (isNearlyEqual(next, target, 0.0015)) next = target;
    emphasisRef.current = next;
    applyEmphasis(next);
    invalidate();
    if (target <= 0 && next === 0) setRendered(false);
  });

  // Render while active, or while fading out after becoming inactive.
  if (!visible) return null;

  return (
    <group>
      {showUnderglow && glowTexture && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, COIN_LAYOUT.groundDecalY * 0.65, 0]}
          scale={[scale, scale, 1]}
          renderOrder={1}
        >
          <planeGeometry args={[glowDiameter, glowDiameter]} />
          <meshBasicMaterial
            ref={underglowMaterialRef}
            map={glowTexture}
            color={underglowColour}
            transparent
            opacity={baseUnderglowOpacity * emphasisRef.current}
            depthWrite={false}
            blending={AdditiveBlending}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}
      {underglow && visible && !glowTexture && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, COIN_LAYOUT.groundDecalY * 0.72, 0]}
          scale={[scale, scale, 1]}
          renderOrder={1}
        >
          <circleGeometry args={[COIN_LAYOUT.pedestalRadius * COIN_LAYOUT.underglowScale, 40]} />
          <meshBasicMaterial
            color={underglowColour}
            transparent
            opacity={baseUnderglowOpacity * 0.65 * emphasisRef.current}
            depthWrite={false}
            blending={AdditiveBlending}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}
      {visible && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, COIN_LAYOUT.groundDecalY, 0]}
          scale={[scale, scale, 1]}
          renderOrder={2}
        >
          <ringGeometry args={[inner, outer, 48]} />
          <meshBasicMaterial
            ref={ringMaterialRef}
            color={colour}
            transparent
            opacity={baseRingOpacity * emphasisRef.current}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}
