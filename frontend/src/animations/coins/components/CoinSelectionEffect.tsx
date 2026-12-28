/* Ground-level selection/movable/finished ring around a 3D miniature.
 *
 * Kept subtle and flat on the board plane so it reads like a tabletop ring
 * around the pedestal rather than a flat token. The SVG token halo remains as
 * the DOM interaction hook; this ring is part of the 3D presentation. */

import { DoubleSide } from "three";
import { COIN_LAYOUT } from "../constants/coinAnimationConfig";

export interface CoinSelectionEffectProps {
  colourHex: string;
  movable?: boolean;
  selected?: boolean;
  finished?: boolean;
  /** Per-token display scale from the layout (defaults to full size). */
  scale?: number;
}

export default function CoinSelectionEffect({
  colourHex,
  movable = false,
  selected = false,
  finished = false,
  scale = 1,
}: CoinSelectionEffectProps) {
  const showSelection = movable || selected;
  const inner = finished
    ? COIN_LAYOUT.finishedRingInner
    : COIN_LAYOUT.selectionRingInner;
  const outer = finished
    ? COIN_LAYOUT.finishedRingOuter
    : COIN_LAYOUT.selectionRingOuter;
  const colour = selected
    ? "#ffe9b0"
    : finished
      ? "#f7d67a"
      : colourHex;
  const opacity = selected ? 0.95 : finished ? 0.8 : 0.62;

  if (!showSelection && !finished) return null;

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, COIN_LAYOUT.groundDecalY, 0]}
      scale={[scale, scale, 1]}
      renderOrder={2}
    >
      <ringGeometry args={[inner, outer, 48]} />
      <meshBasicMaterial
        color={colour}
        transparent
        opacity={opacity}
        depthWrite={false}
        side={DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}
