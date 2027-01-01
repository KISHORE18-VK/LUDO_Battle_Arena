/* Capture / homecoming particle burst and expanding location highlight for one
 * token. Purely visual: transitions in the authoritative actor flags drive it,
 * and the initial flag state is baselined so reconnecting/recovering a match
 * (where a token is already captured or finished) never replays an effect.
 *
 * All motion math lives in utils/coinVisualEffects.ts. Buffers are allocated
 * only while a burst is playing and disposed as soon as it completes, keeping
 * idle scenes cheap and demand-render friendly. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  MeshBasicMaterial,
  PointsMaterial,
  RingGeometry,
  type Mesh,
  type Points,
  type Texture,
} from "three";
import { COIN_LAYOUT } from "../constants/coinAnimationConfig";
import type { CoinQualitySettings } from "../quality/coinQuality";
import {
  COIN_BURST_DURATION_MS,
  burstParticleCount,
  evaluateBurstParticle,
  mixHexRgb,
  ringEnvelope,
  seedBurstParticles,
  type CoinBurstKind,
} from "../utils/coinVisualEffects";
import { wallNowMs as wallNow } from "../environment/houseActivity";

export interface CoinBurstEffectProps {
  /** Authoritative "captured" visual flag (token just returned to BASE). */
  captured: boolean;
  /** Authoritative finished state (backend-confirmed homecoming). */
  finished: boolean;
  colourHex: string;
  quality: CoinQualitySettings;
  /** Per-token layout scale (matched to selection ring geometry). */
  scale: number;
  glowTexture: Texture | null;
}

interface ActiveBurst {
  readonly kind: CoinBurstKind;
  readonly startedAt: number;
  readonly id: number;
}

const RING_VERTICES = 48;

interface BurstLayerProps {
  burst: ActiveBurst;
  colourHex: string;
  burstsFactor: number;
  scale: number;
  glowTexture: Texture | null;
  onComplete: () => void;
}

function BurstLayer({
  burst,
  colourHex,
  burstsFactor,
  scale,
  glowTexture,
  onComplete,
}: BurstLayerProps) {
  const invalidate = useThree((state) => state.invalidate);
  const pointsRef = useRef<Points>(null);
  const ringRef = useRef<Mesh>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const particleCount = useMemo(
    () => burstParticleCount(burst.kind, burstsFactor),
    [burst.kind, burstsFactor],
  );

  const system = useMemo(() => {
    const seeds = seedBurstParticles(burst.kind, particleCount);
    const geometry = new BufferGeometry();
    const positions = new BufferAttribute(
      new Float32Array(particleCount * 3),
      3,
    ).setUsage(DynamicDrawUsage);
    const colours = new BufferAttribute(
      new Float32Array(particleCount * 3),
      3,
    ).setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", positions);
    geometry.setAttribute("color", colours);
    // Sprite size is in world units (the parent group scales local positions by
    // worldHeight), so derive it from the token's actual world height.
    const sizeFactor = burst.kind === "capture" ? 0.14 : 0.115;
    const material = new PointsMaterial({
      size: COIN_LAYOUT.worldHeight * sizeFactor,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    return { seeds, geometry, positions, colours, material };
  }, [burst.kind, glowTexture, particleCount]);

  const ring = useMemo(() => {
    const geometry = new RingGeometry(
      COIN_LAYOUT.selectionRingInner,
      COIN_LAYOUT.selectionRingOuter,
      RING_VERTICES,
    );
    const material = new MeshBasicMaterial({
      color: burst.kind === "capture" ? colourHex : "#ffe9b0",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      toneMapped: false,
    });
    return { geometry, material };
  }, [burst.kind, colourHex]);

  useEffect(
    () => () => {
      system.geometry.dispose();
      system.material.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
    },
    [ring, system],
  );

  const baseColor = useMemo(() => new Color(colourHex), [colourHex]);
  const accentColor = useMemo(
    () => new Color(burst.kind === "capture" ? "#fff1cf" : "#ffd978"),
    [burst.kind],
  );
  const rgbA = useMemo(() => ({ r: baseColor.r, g: baseColor.g, b: baseColor.b }), [baseColor]);
  const rgbB = useMemo(
    () => ({ r: accentColor.r, g: accentColor.g, b: accentColor.b }),
    [accentColor],
  );
  const working = useMemo(() => new Color(), []);

  const applyElapsed = useCallback(
    (elapsed: number) => {
      const duration = COIN_BURST_DURATION_MS[burst.kind];
      if (elapsed >= duration) {
        if (!completedRef.current) {
          completedRef.current = true;
          if (pointsRef.current) pointsRef.current.visible = false;
          if (ringRef.current) ringRef.current.visible = false;
          onCompleteRef.current();
        }
        return false;
      }

      const { seeds, positions, colours, geometry } = system;
      for (let index = 0; index < seeds.length; index += 1) {
        const seed = seeds[index];
        const state = evaluateBurstParticle(burst.kind, seed, elapsed);
        positions.setXYZ(index, state.x, state.y, state.z);
        const mixed = mixHexRgb(rgbA, rgbB, seed.colourMix);
        const brightness = state.opacity;
        colours.setXYZ(
          index,
          mixed.r * brightness,
          mixed.g * brightness,
          mixed.b * brightness,
        );
      }
      positions.needsUpdate = true;
      colours.needsUpdate = true;
      geometry.computeBoundingSphere();

      const envelope = ringEnvelope(
        burst.kind,
        elapsed,
        COIN_LAYOUT.selectionRingOuter * Math.max(scale, 0.01),
      );
      const ringMesh = ringRef.current;
      if (ringMesh) {
        ringMesh.scale.setScalar(envelope.scale / Math.max(COIN_LAYOUT.selectionRingOuter, 0.01));
        working.copy(baseColor).lerp(accentColor, burst.kind === "homecoming" ? 0.55 : 0.25);
        ring.material.color.copy(working);
        ring.material.opacity = envelope.opacity * (burst.kind === "homecoming" ? 0.95 : 0.8);
      }
      return true;
    },
    [accentColor, baseColor, burst.kind, ring.material, rgbA, rgbB, scale, system, working],
  );

  useLayoutEffect(() => {
    applyElapsed(wallNow() - burst.startedAt);
    invalidate();
  }, [applyElapsed, burst.startedAt, invalidate]);

  useFrame(() => {
    if (completedRef.current) return;
    const elapsed = wallNow() - burst.startedAt;
    const alive = applyElapsed(elapsed);
    // Render one final frame after completion/unmount in demand mode.
    if (alive || elapsed >= COIN_BURST_DURATION_MS[burst.kind]) invalidate();
  });

  return (
    <group name={`token-burst-${burst.kind}`}>
      <points ref={pointsRef} geometry={system.geometry} material={system.material} renderOrder={5} />
      <mesh
        ref={ringRef}
        geometry={ring.geometry}
        material={ring.material}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, COIN_LAYOUT.groundDecalY * 1.1, 0]}
        renderOrder={4}
      />
    </group>
  );
}

export default function CoinBurstEffect({
  captured,
  finished,
  colourHex,
  quality,
  scale,
  glowTexture,
}: CoinBurstEffectProps) {
  const prevCapturedRef = useRef(captured);
  const prevFinishedRef = useRef(finished);
  const nextIdRef = useRef(1);
  const [burst, setBurst] = useState<ActiveBurst | null>(null);

  useEffect(() => {
    const canBurst = quality.bursts > 0 && !quality.reducedMotion;
    let next: CoinBurstKind | null = null;
    // A finishing token is also briefly flagged `captured` by the board flash;
    // homecoming always wins so it never plays a capture burst.
    if (canBurst && finished && !prevFinishedRef.current) next = "homecoming";
    else if (canBurst && captured && !prevCapturedRef.current) next = "capture";
    prevCapturedRef.current = captured;
    prevFinishedRef.current = finished;
    if (next) {
      setBurst({ kind: next, startedAt: wallNow(), id: nextIdRef.current++ });
    }
  }, [captured, finished, quality.bursts, quality.reducedMotion]);

  const handleComplete = useCallback(() => {
    setBurst(null);
  }, []);

  if (!burst || quality.bursts <= 0 || quality.reducedMotion) return null;
  return (
    <BurstLayer
      key={burst.id}
      burst={burst}
      colourHex={colourHex}
      burstsFactor={quality.bursts}
      scale={scale}
      glowTexture={glowTexture}
      onComplete={handleComplete}
    />
  );
}
