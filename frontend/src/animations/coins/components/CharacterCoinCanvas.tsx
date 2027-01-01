/* Three.js scene for the 3D character miniatures, rendered as a transparent
 * overlay over the SVG board's own square coordinate space.
 *
 * Each token's SVG anchor (board pixels, including stack offsets) is mapped to
 * the y = 0 ground plane through the inverse camera homography, so the GLB
 * miniature's pedestal stands on the exact cell centre while the model keeps
 * real 3D perspective, depth, lighting and shadows. Every visual enhancement
 * (bevelled plinth, selection hover/underglow, movement facing/trail, capture
 * and homecoming bursts) is layered on top of the same authoritative anchor
 * and returns to it exactly at rest.
 *
 * Rendering is demand-driven while pieces rest on the board: a throttled
 * ambient clock asks for ~24-30fps frames for house particles, a continuous
 * loop runs only while a movement sequence is in flight, and short
 * selection/burst transitions self-invalidate until they settle. The shadow
 * map is cached across ambient frames and refreshed only on geometry changes
 * and while tokens move; heavy setup (renderer mount, PMREM, procedural
 * houses, GLB loads) is deferred/progressive so the board opens instantly. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  PCFSoftShadowMap,
  PMREMGenerator,
  PointsMaterial,
  type DirectionalLight,
  type Group,
  type Mesh,
  type Points,
  type WebGLRenderTarget,
} from "three";
import type { BoardProjection } from "@/animations/dice/utils/boardProjection";
import { prefersReducedMotion } from "@/animations/shared/animationUtils";
import {
  COIN_CAMERA,
  COIN_LAYOUT,
} from "../constants/coinAnimationConfig";
import { characterForHouseIndex } from "../characterRegistry";
import { normalizeDegrees } from "@/features/game/board/boardOrientation";
import type { CoinMovementPhase, CoinMovementSequence } from "../hooks/useCoinMovement";
import {
  evaluateCoinMove,
  type CoinBoardPoint,
  type CoinMovePose,
  type CoinPath,
  type CoinPathOverrides,
} from "../utils/coinPathAnimator";
import {
  coinBoardToGround,
  coinModelScale,
  createCoinBoardProjection,
} from "../utils/characterTransform";
import {
  CAPTURE_RETURN_DURATION_MS,
  HOMECOMING_PULSE_DURATION_MS,
  captureReturnOffset,
  homecomingPulse,
  isNearlyEqual,
  selectionVisual,
  shortestAngleDelta,
  smoothDamp,
  yawToward,
} from "../utils/coinVisualEffects";
import {
  resolveCoinQualitySettings,
  type CoinQualitySettings,
} from "../quality/coinQuality";
import { wallNowMs as wallNow } from "../environment/houseActivity";
import { scheduleIdleTask } from "../utils/idleScheduling";
import HouseEnvironment3D from "./HouseEnvironment3D";
import type { CharacterCoinActor } from "./coinActor";
import CharacterModel from "./CharacterModel";
import CoinSelectionEffect from "./CoinSelectionEffect";
import CoinPedestal, {
  createPedestalGeometry,
  createPedestalMaterials,
  createPedestalTrimGeometry,
  type PedestalAssetSet,
  type PedestalMaterials,
} from "./CoinPedestal";
import CoinBurstEffect from "./CoinBurstEffect";
import type { HouseFlashEvent } from "../environment/houseActivity";
import type { HouseId } from "@/types";

export interface CharacterCoinCanvasProps {
  actors: readonly CharacterCoinActor[];
  sequence: CoinMovementSequence | null;
  phase: CoinMovementPhase;
  maxDpr: number;
  /** Viewer-anchored rotation around the board centre (clockwise degrees). */
  rotationDegrees?: number;
  /** The house whose turn it currently is, if any. */
  activeHouseId?: HouseId | null;
  /** Most recent capture/finish flashes, keyed by the house they target. */
  houseFlashes?: Readonly<Partial<Record<HouseId, HouseFlashEvent>>>;
  /** Presentational quality profile (defaults to a safe high/reduced check). */
  quality?: CoinQualitySettings;
  onContextLost?: () => void;
}

const CANVAS_CAMERA = {
  fov: COIN_CAMERA.fov,
  position: [
    COIN_CAMERA.position[0],
    COIN_CAMERA.position[1],
    COIN_CAMERA.position[2],
  ] as [number, number, number],
  near: COIN_CAMERA.near,
  far: COIN_CAMERA.far,
} as const;

function CameraRig() {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    camera.lookAt(
      COIN_CAMERA.target[0],
      COIN_CAMERA.target[1],
      COIN_CAMERA.target[2],
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate]);
  return null;
}

/** Studio-style image-based lighting so PBR metal/glass read as real materials.
 * Built lazily while idle so PMREM generation never blocks the first paint. */
function EnvironmentRig({ intensity }: { intensity: number }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (intensity <= 0) {
      scene.environmentIntensity = 0;
      scene.environment = null;
      invalidate();
      return undefined;
    }
    let cancelled = false;
    let target: WebGLRenderTarget | null = null;
    const cancelSchedule = scheduleIdleTask(() => {
      if (cancelled) return;
      let generated: WebGLRenderTarget | null = null;
      let pmrem: PMREMGenerator | null = null;
      let room: RoomEnvironment | null = null;
      try {
        pmrem = new PMREMGenerator(gl);
        room = new RoomEnvironment();
        generated = pmrem.fromScene(room, 0.04);
      } catch {
        generated = null;
      } finally {
        room?.dispose();
        pmrem?.dispose();
      }
      if (!generated) return;
      if (cancelled) {
        generated.dispose();
        return;
      }
      target = generated;
      scene.environment = generated.texture;
      scene.environmentIntensity = intensity;
      invalidate();
    }, 400);
    return () => {
      cancelled = true;
      cancelSchedule();
      if (target) {
        if (scene.environment === target.texture) scene.environment = null;
        target.dispose();
        target = null;
      }
    };
  }, [gl, intensity, invalidate, scene]);

  return null;
}

function KeyLight({ quality }: { quality: CoinQualitySettings }) {
  const lightRef = useRef<DirectionalLight>(null);
  const shadowSize = quality.shadowMapSize;
  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    light.shadow.mapSize.set(shadowSize, shadowSize);
    light.shadow.camera.left = -1.85;
    light.shadow.camera.right = 1.85;
    light.shadow.camera.top = 1.85;
    light.shadow.camera.bottom = -1.85;
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 16;
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.014;
    light.shadow.radius = 3;
    light.shadow.camera.updateProjectionMatrix();
  }, [shadowSize]);
  return (
    <directionalLight
      ref={lightRef}
      position={[2.6, 5.2, 2.8]}
      intensity={quality.tier === "low" ? 1.55 : 1.95}
      color="#fff3dc"
      castShadow={quality.shadowMapEnabled}
    />
  );
}

function createContactShadowTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 62);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0.62)");
  gradient.addColorStop(0.5, "rgba(0, 0, 0, 0.3)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

function createGlowTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const centre = size / 2;
  const gradient = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
  gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
  gradient.addColorStop(0.28, "rgba(255, 255, 255, 0.58)");
  gradient.addColorStop(0.62, "rgba(255, 255, 255, 0.14)");
  gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

const REST_POSE: Omit<CoinMovePose, "x" | "y"> = {
  phase: "done",
  lift: 0,
  squash: 0,
  stretch: 0,
  stepIndex: 0,
  progress: 1,
};

const TRAIL_POINT_COUNT = 10;
const TRAIL_SAMPLE_MS = 36;

function movementHeading(
  path: CoinPath,
  pose: CoinMovePose,
  overrides: CoinPathOverrides | undefined,
  projection: BoardProjection,
): number {
  if (pose.phase !== "travel" || path.cells.length === 0) return 0;
  const start = overrides?.start ?? path.from;
  const count = path.cells.length;
  const destination = (index: number): CoinBoardPoint => {
    if (index >= count) return path.cells[count - 1];
    if (index === count - 1 && overrides?.end) return overrides.end;
    return path.cells[Math.max(0, index)];
  };
  const stepIndex = Math.min(count - 1, Math.max(0, pose.stepIndex));
  const from = stepIndex <= 0 ? start : destination(stepIndex - 1);
  const to = destination(stepIndex);
  const groundFrom = coinBoardToGround(from.x, from.y, projection);
  const groundTo = coinBoardToGround(to.x, to.y, projection);
  return yawToward(groundFrom.x, groundFrom.z, groundTo.x, groundTo.z);
}

interface CoinActorProps {
  actor: CharacterCoinActor;
  projection: BoardProjection;
  /** Only set when this token is the one currently animating. */
  sequence: CoinMovementSequence | null;
  overrides?: CoinPathOverrides;
  contactShadowTexture: CanvasTexture | null;
  glowTexture: CanvasTexture | null;
  worldScale: number;
  quality: CoinQualitySettings;
  pedestalAssets: PedestalAssetSet;
  pedestalMaterials: ReadonlyMap<string, PedestalMaterials>;
}

function CoinActor({
  actor,
  projection,
  sequence,
  overrides,
  contactShadowTexture,
  glowTexture,
  worldScale,
  quality,
  pedestalAssets,
  pedestalMaterials,
}: CoinActorProps) {
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const rootRef = useRef<Group>(null);
  const lastShadowMsRef = useRef(0);
  const wasActiveRef = useRef(false);
  const tokenRef = useRef<Group>(null);
  const modelRef = useRef<Group>(null);
  const shadowRef = useRef<Mesh>(null);
  const trailRef = useRef<Points>(null);
  const character = characterForHouseIndex(actor.houseIndex, actor.tokenIndex);
  const materialSet = pedestalMaterials.get(actor.colourHex);

  const path = useMemo<CoinPath | null>(
    () =>
      sequence
        ? {
            from: sequence.from,
            cells: sequence.cells,
            stepMs: sequence.stepMs,
            settleMs: sequence.settleMs,
          }
        : null,
    [sequence],
  );

  const target = useMemo(
    () => selectionVisual(actor.selected, actor.movable),
    [actor.movable, actor.selected],
  );
  const targetWeight = target.weight;
  const selectionCurrentRef = useRef(targetWeight);
  const selectionTargetRef = useRef(targetWeight);
  selectionTargetRef.current = targetWeight;
  const yawCurrentRef = useRef(0);
  const yawTargetRef = useRef(0);

  // Authoritative capture/finish transitions drive short visual effects, but
  // the initial flag value is baselined so reconnect/resync mounts stay calm.
  const prevCapturedRef = useRef(actor.captured);
  const prevFinishedRef = useRef(actor.finished);
  const captureStartRef = useRef<number | null>(null);
  const homeStartRef = useRef<number | null>(null);

  const trailBaseColor = useMemo(() => new Color(actor.colourHex), [actor.colourHex]);
  const trail = useMemo(() => {
    if (!quality.trail) return null;
    const geometry = new BufferGeometry();
    const positions = new BufferAttribute(
      new Float32Array(TRAIL_POINT_COUNT * 3),
      3,
    ).setUsage(DynamicDrawUsage);
    const colours = new BufferAttribute(
      new Float32Array(TRAIL_POINT_COUNT * 3),
      3,
    ).setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", positions);
    geometry.setAttribute("color", colours);
    const material = new PointsMaterial({
      // PointsMaterial size is in world units while the token group scales its
      // local geometry by worldHeight, so scale the sprite the same way.
      size: COIN_LAYOUT.worldHeight * 0.08,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    return { geometry, positions, colours, material };
  }, [glowTexture, quality.trail]);

  useEffect(
    () => () => {
      trail?.geometry.dispose();
      trail?.material.dispose();
    },
    [trail],
  );

  const applyCurrent = useCallback(() => {
    const root = rootRef.current;
    const token = tokenRef.current;
    const model = modelRef.current;
    const shadow = shadowRef.current;
    if (!root) return;

    const now = wallNow();
    let pose: CoinMovePose;
    let elapsed = 0;
    if (sequence && path) {
      elapsed = wallNow() - sequence.startedAt;
      pose = evaluateCoinMove(path, elapsed, overrides);
      yawTargetRef.current = quality.reducedMotion
        ? 0
        : movementHeading(path, pose, overrides, projection);
    } else {
      pose = { ...REST_POSE, x: actor.x, y: actor.y };
      yawTargetRef.current = 0;
    }

    // Actor anchors and movement paths are already expressed in the visual
    // (rotated) board space by Board, so they map straight through the same
    // homography as the SVG rotor.
    const ground = coinBoardToGround(pose.x, pose.y, projection);
    root.position.set(ground.x, 0, ground.z);

    if (quality.reducedMotion) {
      selectionCurrentRef.current = selectionTargetRef.current;
      yawCurrentRef.current = 0;
    }

    const weight = selectionCurrentRef.current;
    const selectLift = COIN_LAYOUT.selectionLift * weight;

    let captureLift = 0;
    let captureScale = 1;
    if (captureStartRef.current !== null) {
      const captureElapsed = now - captureStartRef.current;
      if (captureElapsed >= CAPTURE_RETURN_DURATION_MS) {
        captureStartRef.current = null;
      } else if (!quality.reducedMotion) {
        const fx = captureReturnOffset(captureElapsed);
        captureLift = fx.lift;
        captureScale = fx.scale;
      }
    }

    let homeLift = 0;
    let homeScale = 1;
    if (homeStartRef.current !== null) {
      const homeElapsed = now - homeStartRef.current;
      if (homeElapsed >= HOMECOMING_PULSE_DURATION_MS) {
        homeStartRef.current = null;
      } else if (!quality.reducedMotion) {
        const fx = homecomingPulse(homeElapsed);
        homeLift = fx.lift;
        homeScale = fx.scale;
      }
    }

    if (token) {
      const selectionScale = 1 + (target.scale - 1) * weight;
      token.position.y = pose.lift + selectLift + captureLift + homeLift;
      token.scale.setScalar(actor.scale * selectionScale * captureScale * homeScale);
      token.rotation.y = quality.reducedMotion ? 0 : yawCurrentRef.current;
    }
    if (model) {
      model.position.y = COIN_LAYOUT.pedestalHeight;
      const scaleY = Math.max(0.5, 1 + pose.stretch - pose.squash);
      const scaleXZ = 1 + pose.squash * 0.5 - pose.stretch * 0.25;
      model.scale.set(scaleXZ, scaleY, scaleXZ);
    }
    if (shadow) {
      const liftForShadow = pose.lift + selectLift * 0.65 + captureLift;
      const shadowScale = (1 + liftForShadow * 0.85) * actor.scale;
      shadow.scale.set(shadowScale, shadowScale, 1);
      const material = shadow.material as { opacity: number };
      material.opacity = Math.max(0.08, 0.46 - liftForShadow * 0.95);
    }

    // Optional movement trail sampled backwards along the authoritative path.
    const trailPoints = trailRef.current;
    if (trail && trailPoints) {
      if (sequence && path && !quality.reducedMotion) {
        trailPoints.visible = true;
        const base = trailBaseColor;
        for (let index = 0; index < TRAIL_POINT_COUNT; index += 1) {
          const sampleElapsed = Math.max(0, elapsed - (index + 1) * TRAIL_SAMPLE_MS);
          const samplePose = evaluateCoinMove(path, sampleElapsed, overrides);
          const sampleGround = coinBoardToGround(samplePose.x, samplePose.y, projection);
          const localX = (sampleGround.x - ground.x) / Math.max(worldScale, 1e-4);
          const localZ = (sampleGround.z - ground.z) / Math.max(worldScale, 1e-4);
          const localY = 0.035 + samplePose.lift;
          trail.positions.setXYZ(index, localX, localY, localZ);
          const fade = Math.max(0, 1 - index / TRAIL_POINT_COUNT) ** 1.5 * 0.75;
          trail.colours.setXYZ(
            index,
            base.r * fade,
            base.g * fade,
            base.b * fade,
          );
        }
        trail.positions.needsUpdate = true;
        trail.colours.needsUpdate = true;
      } else {
        trailPoints.visible = false;
      }
    }
  }, [
    actor.scale,
    actor.x,
    actor.y,
    overrides,
    path,
    projection,
    quality.reducedMotion,
    sequence,
    target.scale,
    trail,
    trailBaseColor,
    worldScale,
  ]);

  useLayoutEffect(() => {
    const now = wallNow();
    const finishedNow = actor.finished;
    const capturedNow = actor.captured;
    if (finishedNow && !prevFinishedRef.current) homeStartRef.current = now;
    if (!finishedNow) homeStartRef.current = null;
    prevFinishedRef.current = finishedNow;

    // Finishing also toggles the board's captured flash; homecoming wins.
    if (capturedNow && !prevCapturedRef.current && !finishedNow) {
      captureStartRef.current = now;
    }
    if (!capturedNow) captureStartRef.current = null;
    prevCapturedRef.current = capturedNow;

    if (quality.reducedMotion) {
      captureStartRef.current = null;
      homeStartRef.current = null;
    }
    applyCurrent();
    invalidate();
  }, [actor.captured, actor.finished, applyCurrent, invalidate, quality.reducedMotion]);

  useLayoutEffect(() => {
    // Re-apply immediately when the selection/eligibility target changes; the
    // frame loop below smoothly damps towards it and self-invalidates.
    applyCurrent();
    invalidate();
  }, [applyCurrent, invalidate, targetWeight]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, Math.max(0, delta));
    const currentTarget = selectionTargetRef.current;
    if (quality.reducedMotion) {
      selectionCurrentRef.current = currentTarget;
      yawCurrentRef.current = 0;
    } else {
      selectionCurrentRef.current = smoothDamp(
        selectionCurrentRef.current,
        currentTarget,
        14,
        dt,
      );
      if (isNearlyEqual(selectionCurrentRef.current, currentTarget, 0.0015)) {
        selectionCurrentRef.current = currentTarget;
      }
      const yawDelta = shortestAngleDelta(yawCurrentRef.current, yawTargetRef.current);
      if (Math.abs(yawDelta) > 0.001) {
        yawCurrentRef.current += yawDelta * (1 - Math.exp(-9 * dt));
      } else {
        yawCurrentRef.current = yawTargetRef.current;
      }
    }

    // Keep rendering while a capture/homecoming timeline is still pending so
    // the frame that crosses its duration applies the exact rest pose and
    // clears the timer (no sub-pixel residue left behind).
    const capturePending = captureStartRef.current !== null;
    const homePending = homeStartRef.current !== null;
    const yawRemaining = Math.abs(
      shortestAngleDelta(yawCurrentRef.current, yawTargetRef.current),
    );
    const selectionRemaining = Math.abs(
      selectionCurrentRef.current - currentTarget,
    );
    const active =
      sequence !== null ||
      capturePending ||
      homePending ||
      yawRemaining > 0.004 ||
      selectionRemaining > 0.002;

    if (active) {
      applyCurrent();
      // Shadow maps are cached across ambient frames; refresh them at a
      // modest cadence only while a token is actually moving/settling.
      if (quality.shadowMapEnabled && gl.shadowMap.enabled) {
        const nowMs = wallNow();
        if (!wasActiveRef.current || nowMs - lastShadowMsRef.current >= 50) {
          gl.shadowMap.needsUpdate = true;
          lastShadowMsRef.current = nowMs;
        }
      }
      invalidate();
    } else if (wasActiveRef.current) {
      // Final settle frame: snap the applied pose and refresh the cached
      // shadow once so the resting board has no stale shadow silhouette.
      applyCurrent();
      if (quality.shadowMapEnabled && gl.shadowMap.enabled) {
        gl.shadowMap.needsUpdate = true;
      }
      invalidate();
    }
    wasActiveRef.current = active;
  });

  // Keep the trail hidden on the very first paint until a sequence applies it.
  useLayoutEffect(() => {
    if (trailRef.current && !sequence) trailRef.current.visible = false;
  }, [sequence, trail]);

  return (
    <group ref={rootRef} scale={worldScale}>
      {contactShadowTexture && (
        <mesh
          ref={shadowRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, COIN_LAYOUT.groundDecalY * 0.5, 0]}
          renderOrder={0}
        >
          <planeGeometry
            args={[COIN_LAYOUT.contactShadowSize, COIN_LAYOUT.contactShadowSize]}
          />
          <meshBasicMaterial
            map={contactShadowTexture}
            transparent
            depthWrite={false}
            opacity={0.46}
            toneMapped={false}
          />
        </mesh>
      )}
      <CoinSelectionEffect
        colourHex={actor.colourHex}
        movable={actor.movable}
        selected={actor.selected}
        finished={actor.finished}
        scale={actor.scale}
        underglow={quality.underglow}
        glowTexture={glowTexture}
        reducedMotion={quality.reducedMotion}
      />
      {trail && (
        <points
          ref={trailRef}
          geometry={trail.geometry}
          material={trail.material}
          frustumCulled={false}
          renderOrder={3}
        />
      )}
      <CoinBurstEffect
        captured={actor.captured}
        finished={actor.finished}
        colourHex={actor.colourHex}
        quality={quality}
        scale={actor.scale}
        glowTexture={glowTexture}
      />
      <group ref={tokenRef} scale={actor.scale}>
        {materialSet && (
          <CoinPedestal
            assets={pedestalAssets}
            materials={materialSet}
            castShadow={quality.shadowMapEnabled}
          />
        )}
        <group ref={modelRef} position={[0, COIN_LAYOUT.pedestalHeight, 0]}>
          <CharacterModel
            url={character.assetPath}
            castShadow={quality.tier === "high"}
          />
        </group>
      </group>
    </group>
  );
}

interface CoinSceneProps {
  actors: readonly CharacterCoinActor[];
  sequence: CoinMovementSequence | null;
  phase: CoinMovementPhase;
  rotationDegrees: number;
  activeHouseId?: HouseId | null;
  houseFlashes?: Readonly<Partial<Record<HouseId, HouseFlashEvent>>>;
  quality: CoinQualitySettings;
}

function CoinScene({
  actors,
  sequence,
  phase,
  rotationDegrees,
  activeHouseId,
  houseFlashes,
  quality,
}: CoinSceneProps) {
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const projection = useMemo(() => createCoinBoardProjection(), []);
  const worldScale = coinModelScale();

  const texture = useMemo(() => createContactShadowTexture(), []);
  const glowTexture = useMemo(() => createGlowTexture(), []);
  useEffect(
    () => () => {
      texture?.dispose();
      glowTexture?.dispose();
    },
    [glowTexture, texture],
  );

  const pedestalGeometry = useMemo(() => createPedestalGeometry(), []);
  const pedestalTrimGeometry = useMemo(() => createPedestalTrimGeometry(), []);
  const pedestalAssets = useMemo<PedestalAssetSet>(
    () => ({ geometry: pedestalGeometry, trimGeometry: pedestalTrimGeometry }),
    [pedestalGeometry, pedestalTrimGeometry],
  );
  useEffect(
    () => () => {
      pedestalGeometry.dispose();
      pedestalTrimGeometry.dispose();
    },
    [pedestalGeometry, pedestalTrimGeometry],
  );

  const colourKey = useMemo(
    () => Array.from(new Set(actors.map((actor) => actor.colourHex))).sort().join("|"),
    [actors],
  );
  const pedestalMaterials = useMemo(() => {
    const map = new Map<string, PedestalMaterials>();
    for (const hex of colourKey.split("|")) {
      if (!hex) continue;
      map.set(hex, createPedestalMaterials(hex, quality));
    }
    return map;
  }, [colourKey, quality]);
  useEffect(
    () => () => {
      for (const set of pedestalMaterials.values()) {
        set.plinth.dispose();
        set.trim.dispose();
      }
    },
    [pedestalMaterials],
  );

  const anchors = actors.map((actor) => ({
    tokenId: actor.tokenId,
    x: actor.x,
    y: actor.y,
  }));
  const actorSignature = actors
    .map(
      (actor) =>
        `${actor.tokenId}:${actor.x}:${actor.y}:${actor.scale}:${actor.colourHex}:${
          actor.selected ? 1 : 0
        }${actor.movable ? 1 : 0}${actor.finished ? 1 : 0}${actor.captured ? 1 : 0}`,
    )
    .join("|");
  const sequenceId = sequence?.id ?? null;

  // The movement controller starts one commit after the state snapshot moved
  // the actor anchors to their destination. Remember both the last rendered
  // anchors and the anchor a token just changed away from, so the in-flight
  // path always starts from the token's real previous (stacked) position and
  // ends on its real destination (stacked) position.
  const lastAnchorsRef = useRef<Map<string, CoinBoardPoint>>(new Map());
  const changedFromRef = useRef<Map<string, CoinBoardPoint>>(new Map());
  const overridesRef = useRef<{
    sequenceId: number | null;
    overrides: CoinPathOverrides;
  }>({ sequenceId: null, overrides: {} });

  useLayoutEffect(() => {
    const previous = lastAnchorsRef.current;
    for (const anchor of anchors) {
      const previousAnchor = previous.get(anchor.tokenId);
      if (
        previousAnchor &&
        (previousAnchor.x !== anchor.x || previousAnchor.y !== anchor.y)
      ) {
        changedFromRef.current.set(anchor.tokenId, previousAnchor);
      }
    }
    lastAnchorsRef.current = new Map(
      anchors.map((anchor) => [anchor.tokenId, { x: anchor.x, y: anchor.y }]),
    );
  });

  if (sequence && overridesRef.current.sequenceId !== sequence.id) {
    const end = anchors.find((anchor) => anchor.tokenId === sequence.tokenId);
    const lastRendered = lastAnchorsRef.current.get(sequence.tokenId);
    const justMovedFrom = changedFromRef.current.get(sequence.tokenId);
    // Same-commit case: anchors changed in this render, before the layout effect.
    const sameCommitStart =
      lastRendered &&
      end &&
      (lastRendered.x !== end.x || lastRendered.y !== end.y)
        ? lastRendered
        : undefined;
    const start = sameCommitStart ?? justMovedFrom ?? sequence.from;
    overridesRef.current = {
      sequenceId: sequence.id,
      overrides: {
        start: { x: start.x, y: start.y },
        ...(end ? { end: { x: end.x, y: end.y } } : {}),
      },
    };
  } else if (!sequence && overridesRef.current.sequenceId !== null) {
    overridesRef.current = { sequenceId: null, overrides: {} };
  }

  useEffect(() => {
    if (gl.shadowMap.enabled) gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [actorSignature, gl, invalidate, phase, rotationDegrees, sequenceId]);

  const movingTokenId = sequence?.tokenId ?? null;
  const overrides = overridesRef.current;

  return (
    <>
      <CameraRig />
      <EnvironmentRig intensity={quality.environmentIntensity} />
      <ambientLight intensity={quality.tier === "low" ? 0.82 : 0.6} />
      <hemisphereLight
        args={["#fff8ea", "#241b46", quality.tier === "low" ? 0.62 : 0.52]}
      />
      <KeyLight quality={quality} />
      <directionalLight
        position={[-3.2, 2.4, -2.6]}
        intensity={quality.tier === "low" ? 0.55 : 0.82}
        color="#c3b3ff"
      />

      {/* Transparent shadow catcher: darkens only where miniatures cast shadows. */}
      {quality.shadowMapEnabled && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.0015, 0]} receiveShadow>
          <planeGeometry args={[4, 4]} />
          <shadowMaterial transparent opacity={0.24} depthWrite={false} />
        </mesh>
      )}

      <HouseEnvironment3D
        projection={projection}
        rotationDegrees={rotationDegrees}
        activeHouseId={activeHouseId}
        houseFlashes={houseFlashes}
        quality={quality}
      />

      {actors.map((actor) => {
        const moving = movingTokenId === actor.tokenId && sequence !== null;
        return (
          <CoinActor
            key={actor.tokenId}
            actor={actor}
            projection={projection}
            sequence={moving ? sequence : null}
            overrides={
              moving && overrides.sequenceId === sequence?.id
                ? overrides.overrides
                : undefined
            }
            contactShadowTexture={texture}
            glowTexture={glowTexture}
            worldScale={worldScale}
            quality={quality}
            pedestalAssets={pedestalAssets}
            pedestalMaterials={pedestalMaterials}
          />
        );
      })}
    </>
  );
}

export default function CharacterCoinCanvas({
  actors,
  sequence,
  phase,
  maxDpr,
  rotationDegrees = 0,
  activeHouseId = null,
  houseFlashes,
  quality,
  onContextLost,
}: CharacterCoinCanvasProps) {
  const rotation = normalizeDegrees(rotationDegrees);
  const fallbackQuality = useMemo(
    () => resolveCoinQualitySettings("high", prefersReducedMotion()),
    [],
  );
  const settings = quality ?? fallbackQuality;

  // Let the SVG board paint and accept input before creating the WebGL renderer
  // and R3F scene. The overlay is purely visual, so a short deferred mount is
  // imperceptible and removes the stalled first-open experience.
  const [rendererReady, setRendererReady] = useState(false);
  useEffect(() => {
    return scheduleIdleTask(() => setRendererReady(true), 250);
  }, []);

  const activeSequence =
    phase === "MOVING" && sequence !== null && sequence.animate
      ? sequence
      : null;
  const animating = activeSequence !== null;
  const optionsRef = useRef({ onContextLost, settings });
  optionsRef.current = { onContextLost, settings };
  const detachRef = useRef<(() => void) | null>(null);

  const handleCreated = useCallback((state: RootState) => {
    const activeSettings = optionsRef.current.settings;
    state.gl.shadowMap.enabled = activeSettings.shadowMapEnabled;
    state.gl.shadowMap.type = PCFSoftShadowMap;
    // Ambient/glow frames must not redraw the whole shadow map; it is refreshed
    // explicitly on geometry changes and during token movement.
    state.gl.shadowMap.autoUpdate = false;
    state.gl.shadowMap.needsUpdate = activeSettings.shadowMapEnabled;
    state.gl.toneMappingExposure = activeSettings.toneMappingExposure;
    const canvas = state.gl.domElement;
    const handleLost = (event: Event) => {
      event.preventDefault();
      optionsRef.current.onContextLost?.();
    };
    canvas.addEventListener("webglcontextlost", handleLost);
    detachRef.current = () =>
      canvas.removeEventListener("webglcontextlost", handleLost);
  }, []);

  useEffect(
    () => () => {
      detachRef.current?.();
      detachRef.current = null;
    },
    [],
  );

  if (!rendererReady) return null;

  return (
    <Canvas
      className="character-coin-canvas"
      shadows={settings.shadowMapEnabled}
      dpr={[0.75, maxDpr]}
      frameloop={animating ? "always" : "demand"}
      camera={CANVAS_CAMERA}
      gl={{
        antialias: settings.tier !== "low",
        alpha: true,
        stencil: false,
        powerPreference: "high-performance",
      }}
      onCreated={handleCreated}
      fallback={null}
    >
      <CoinScene
        actors={actors}
        sequence={activeSequence}
        phase={phase}
        rotationDegrees={rotation}
        activeHouseId={activeHouseId}
        houseFlashes={houseFlashes}
        quality={settings}
      />
    </Canvas>
  );
}
