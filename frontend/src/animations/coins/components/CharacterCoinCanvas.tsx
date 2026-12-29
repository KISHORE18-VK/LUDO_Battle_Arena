/* Three.js scene for the 3D character miniatures, rendered as a transparent
 * overlay over the SVG board's own square coordinate space.
 *
 * Each token's SVG anchor (board pixels, including stack offsets) is mapped to
 * the y = 0 ground plane through the inverse camera homography, so the GLB
 * miniature's pedestal stands on the exact cell centre while the model keeps
 * real 3D perspective, depth, lighting and shadows.
 *
 * Rendering is demand-driven while pieces rest on the board and switches to a
 * continuous loop only while a movement sequence is in flight. Only the GLBs
 * of tokens actually on the board are requested. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  CanvasTexture,
  PCFSoftShadowMap,
  PMREMGenerator,
  type DirectionalLight,
  type Group,
  type Mesh,
} from "three";
import type { BoardProjection } from "@/animations/dice/utils/boardProjection";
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
import HouseEnvironment3D from "./HouseEnvironment3D";
import type { CharacterCoinActor } from "./coinActor";
import CharacterModel from "./CharacterModel";
import CoinSelectionEffect from "./CoinSelectionEffect";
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
  onContextLost?: () => void;
}

function wallNow(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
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

const CANVAS_GL = {
  antialias: true,
  alpha: true,
  powerPreference: "high-performance" as const,
};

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

/** Studio-style image-based lighting so PBR metal/glass read as real materials. */
function EnvironmentRig() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.62;
    room.dispose();
    pmrem.dispose();
    invalidate();
    return () => {
      if (scene.environment === target.texture) {
        scene.environment = null;
      }
      target.dispose();
    };
  }, [gl, invalidate, scene]);

  return null;
}

function KeyLight() {
  const lightRef = useRef<DirectionalLight>(null);
  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    const size = COIN_LAYOUT.shadowMapSize;
    light.shadow.mapSize.set(size, size);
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
  }, []);
  return (
    <directionalLight
      ref={lightRef}
      position={[2.6, 5.2, 2.8]}
      intensity={2.05}
      color="#fff3dc"
      castShadow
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

const REST_POSE: Omit<CoinMovePose, "x" | "y"> = {
  phase: "done",
  lift: 0,
  squash: 0,
  stretch: 0,
  stepIndex: 0,
  progress: 1,
};

interface CoinActorProps {
  actor: CharacterCoinActor;
  projection: BoardProjection;
  /** Only set when this token is the one currently animating. */
  sequence: CoinMovementSequence | null;
  overrides?: CoinPathOverrides;
  contactShadowTexture: CanvasTexture | null;
  worldScale: number;
}

function CoinActor({
  actor,
  projection,
  sequence,
  overrides,
  contactShadowTexture,
  worldScale,
}: CoinActorProps) {
  const invalidate = useThree((state) => state.invalidate);
  const rootRef = useRef<Group>(null);
  const modelRef = useRef<Group>(null);
  const shadowRef = useRef<Mesh>(null);
  const character = characterForHouseIndex(actor.houseIndex, actor.tokenIndex);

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

  const applyPose = useCallback(
    (pose: CoinMovePose, scale: number) => {
      const root = rootRef.current;
      const model = modelRef.current;
      const shadow = shadowRef.current;
      if (!root) return;
      // Actor anchors and movement paths are already expressed in the visual
      // (rotated) board space by Board, so they map straight through the same
      // homography as the SVG rotor.
      const ground = coinBoardToGround(pose.x, pose.y, projection);
      root.position.set(ground.x, 0, ground.z);
      if (model) {
        model.position.y = pose.lift;
        const scaleY = Math.max(0.5, 1 + pose.stretch - pose.squash);
        const scaleXZ = 1 + pose.squash * 0.5 - pose.stretch * 0.25;
        model.scale.set(scaleXZ * scale, scaleY * scale, scaleXZ * scale);
      }
      if (shadow) {
        const shadowScale = 1 + pose.lift * 0.85;
        shadow.scale.set(shadowScale * scale, shadowScale * scale, 1);
        const material = shadow.material as { opacity: number };
        material.opacity = Math.max(0.1, 0.46 - pose.lift * 0.95);
      }
    },
    [projection],
  );

  const applyCurrent = useCallback(() => {
    if (sequence && path) {
      const elapsed = wallNow() - sequence.startedAt;
      applyPose(evaluateCoinMove(path, elapsed, overrides), actor.scale);
      return;
    }
    applyPose({ ...REST_POSE, x: actor.x, y: actor.y }, actor.scale);
  }, [actor.scale, actor.x, actor.y, applyPose, overrides, path, sequence]);

  useLayoutEffect(() => {
    applyCurrent();
    invalidate();
  }, [applyCurrent, invalidate]);

  useFrame(() => {
    if (sequence) applyCurrent();
  });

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
      />
      <group ref={modelRef}>
        <CharacterModel url={character.assetPath} />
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
}

function CoinScene({
  actors,
  sequence,
  phase,
  rotationDegrees,
  activeHouseId,
  houseFlashes,
}: CoinSceneProps) {
  const invalidate = useThree((state) => state.invalidate);
  const projection = useMemo(() => createCoinBoardProjection(), []);
  const worldScale = coinModelScale();

  const texture = useMemo(() => createContactShadowTexture(), []);
  useEffect(
    () => () => {
      texture?.dispose();
    },
    [texture],
  );

  const anchors = actors.map((actor) => ({
    tokenId: actor.tokenId,
    x: actor.x,
    y: actor.y,
  }));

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
    invalidate();
  }, [anchors, invalidate, phase, rotationDegrees, sequence]);

  const movingTokenId = sequence?.tokenId ?? null;
  const overrides = overridesRef.current;

  return (
    <>
      <CameraRig />
      <EnvironmentRig />
      <ambientLight intensity={0.62} />
      <hemisphereLight args={["#fff8ea", "#241b46", 0.55]} />
      <KeyLight />
      <directionalLight
        position={[-3.2, 2.4, -2.6]}
        intensity={0.7}
        color="#c3b3ff"
      />

      {/* Transparent shadow catcher: darkens only where miniatures cast shadows. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.0015, 0]} receiveShadow>
        <planeGeometry args={[4, 4]} />
        <shadowMaterial transparent opacity={0.24} depthWrite={false} />
      </mesh>

      <HouseEnvironment3D
        projection={projection}
        rotationDegrees={rotationDegrees}
        activeHouseId={activeHouseId}
        houseFlashes={houseFlashes}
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
            worldScale={worldScale}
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
  onContextLost,
}: CharacterCoinCanvasProps) {
  const rotation = normalizeDegrees(rotationDegrees);
  const activeSequence =
    phase === "MOVING" && sequence !== null && sequence.animate
      ? sequence
      : null;
  const animating = activeSequence !== null;
  const optionsRef = useRef({ onContextLost });
  optionsRef.current = { onContextLost };
  const detachRef = useRef<(() => void) | null>(null);

  const handleCreated = useCallback((state: RootState) => {
    state.gl.shadowMap.enabled = true;
    state.gl.shadowMap.type = PCFSoftShadowMap;
    state.gl.toneMappingExposure = 1.08;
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

  return (
    <Canvas
      className="character-coin-canvas"
      shadows
      dpr={[1, maxDpr]}
      frameloop={animating ? "always" : "demand"}
      camera={CANVAS_CAMERA}
      gl={CANVAS_GL}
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
      />
    </Canvas>
  );
}
