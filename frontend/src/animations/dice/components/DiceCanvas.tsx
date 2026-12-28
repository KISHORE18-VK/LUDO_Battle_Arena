/* Three.js scene for the 3D die, rendered as a transparent overlay on top of
 * the Ludo board's own square coordinate space.
 *
 * Rendering, geometry, lighting and frame-driven motion live here. The scene
 * only reads the authoritative roll sequence supplied by useDiceAnimation; it
 * never picks a dice value. Board coordinates come from the board SVG space:
 * the die's contact point is mapped to the exact board pixel through the
 * inverse camera homography, while the cube keeps real 3D perspective, depth
 * and shadows. Rendering is demand-driven while the settled result is held and
 * the whole scene is unmounted by Dice3D once the fade-out reaches HIDDEN, so
 * no GPU work happens while the board is clean. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei/core/RoundedBox";
import {
  CanvasTexture,
  CylinderGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  Quaternion,
  Vector3,
  type DirectionalLight,
  type Group,
  type Mesh,
} from "three";
import type { AnimationPhase } from "../../shared/animationConstants";
import { clamp, easeOutCubic } from "../../shared/animationUtils";
import {
  DICE_BOARD,
  DICE_CAMERA,
  DICE_GEOMETRY,
  DICE_MAX_LIFT,
  DICE_PIPS,
  DICE_TIMING,
  getDiceStaticAnchor,
  getDiceStaticYaw,
  type DiceRollSequence,
  type DiceValue,
} from "../constants/diceConfig";
import { createBoardProjection, type BoardProjection } from "../utils/boardProjection";
import {
  normalizeDegrees,
  rotateBoardPoint,
} from "@/features/game/board/boardOrientation";
import {
  computeTumbleQuaternion,
  createTumbleScratch,
  getCubeSupportHeight,
} from "../utils/diceMotion";
import {
  DICE_FACE_NORMALS,
  getRestingOrientation,
} from "../utils/diceOrientation";
import {
  createRollPlan,
  evaluateRollPose,
  type DiceRollPlan,
} from "../utils/diceTrajectory";

const FACE_VALUES: readonly DiceValue[] = [1, 2, 3, 4, 5, 6];
const CUBE_ARGS: [number, number, number] = [
  DICE_GEOMETRY.size,
  DICE_GEOMETRY.size,
  DICE_GEOMETRY.size,
];
const ANIMATING_PHASES: ReadonlySet<AnimationPhase> = new Set([
  "ROLLING",
  "BOUNCING",
  "SETTLING",
]);
const VISIBLE_PHASES: ReadonlySet<AnimationPhase> = new Set([
  "ROLLING",
  "BOUNCING",
  "SETTLING",
  "RESULT_DISPLAYED",
  "FADING_OUT",
]);
const FADE_END_SCALE = 0.84;

export interface DiceCanvasProps {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  /** Face shown at rest (authoritative value, or null before any roll). */
  value: DiceValue | null;
  maxDpr: number;
  /** Viewer-anchored rotation around the board centre (clockwise degrees). */
  rotationDegrees?: number;
  onContextLost?: () => void;
}

/** Map a board-space dice point (relative to board centre) through rotation + homography. */
export function dicePointToGround(
  relativeX: number,
  relativeY: number,
  rotationDegrees: number,
  projection: BoardProjection,
) {
  const visual = rotateBoardPoint(
    {
      x: DICE_BOARD.centerX + relativeX,
      y: DICE_BOARD.centerY + relativeY,
    },
    rotationDegrees,
  );
  return projection.boardToGround(visual.x, visual.y);
}

function wallNow(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function fadeProgressSince(startedAt: number | null): number {
  if (startedAt === null) return 0;
  return clamp((wallNow() - startedAt) / DICE_TIMING.fadeOutMs, 0, 1);
}

interface StaticPose {
  x: number;
  y: number;
  z: number;
  quaternion: Quaternion;
}

interface ActorState {
  fromQuaternion: Quaternion;
  targetQuaternion: Quaternion;
  plan: DiceRollPlan | null;
  planSequenceId: number | null;
  scratch: ReturnType<typeof createTumbleScratch>;
}

function CameraRig() {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    camera.lookAt(
      DICE_CAMERA.target[0],
      DICE_CAMERA.target[1],
      DICE_CAMERA.target[2],
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate]);
  return null;
}

function KeyLight() {
  const lightRef = useRef<DirectionalLight>(null);
  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    light.shadow.mapSize.set(512, 512);
    light.shadow.camera.left = -1.9;
    light.shadow.camera.right = 1.9;
    light.shadow.camera.top = 1.9;
    light.shadow.camera.bottom = -1.9;
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 18;
    light.shadow.bias = -0.0005;
    light.shadow.radius = 3;
    light.shadow.camera.updateProjectionMatrix();
  }, []);
  return (
    <directionalLight
      ref={lightRef}
      position={[2.6, 5.2, 2.8]}
      intensity={2.15}
      color="#fff6e4"
      castShadow
    />
  );
}

function DiceActor({
  phase,
  sequence,
  value,
  active,
  visible,
  rotationDegrees,
}: {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  value: DiceValue | null;
  active: boolean;
  visible: boolean;
  rotationDegrees: number;
}) {
  const groupRef = useRef<Group>(null);
  const projection = useMemo(() => createBoardProjection(), []);

  // Resources created once per mount and explicitly disposed on unmount.
  const pipGeometry = useMemo(
    () =>
      new CylinderGeometry(
        DICE_GEOMETRY.pipRadius,
        DICE_GEOMETRY.pipRadius,
        DICE_GEOMETRY.pipHeight,
        20,
        1,
      ),
    [],
  );
  const pipMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: "#171226",
        roughness: 0.34,
        metalness: 0.06,
      }),
    [],
  );
  useEffect(
    () => () => {
      pipGeometry.dispose();
      pipMaterial.dispose();
    },
    [pipGeometry, pipMaterial],
  );

  const faceOrientations = useMemo(() => {
    const map = {} as Record<DiceValue, Quaternion>;
    const planeNormal = new Vector3(0, 0, 1);
    for (const face of FACE_VALUES) {
      map[face] = new Quaternion().setFromUnitVectors(
        planeNormal,
        DICE_FACE_NORMALS[face],
      );
    }
    return map;
  }, []);

  // Settled poses for values that arrive from state (reconnect/resync/initial
  // snapshot) without a roll sequence: deterministic face + seeded yaw/anchor.
  const staticPoses = useMemo(() => {
    const map = {} as Record<DiceValue, StaticPose>;
    for (const face of FACE_VALUES) {
      const anchor = getDiceStaticAnchor(face);
      const ground = dicePointToGround(
        anchor.x,
        anchor.y,
        rotationDegrees,
        projection,
      );
      map[face] = {
        x: ground.x,
        y: DICE_GEOMETRY.size / 2,
        z: ground.z,
        quaternion: getRestingOrientation(face, getDiceStaticYaw(face)),
      };
    }
    return map;
  }, [projection, rotationDegrees]);

  const stateRef = useRef<ActorState>({
    fromQuaternion: new Quaternion(),
    targetQuaternion: new Quaternion(),
    plan: null,
    planSequenceId: null,
    scratch: createTumbleScratch(),
  });

  const animating = active && Boolean(sequence?.animate);
  const sequenceId = sequence?.id ?? null;
  const fadeStartRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    const state = stateRef.current;
    if (!group) return;
    if (!sequence) {
      state.plan = null;
      state.planSequenceId = null;
      return;
    }
    if (state.planSequenceId === sequence.id) return;
    const plan = createRollPlan(sequence);
    state.planSequenceId = sequence.id;
    state.plan = plan;
    state.targetQuaternion.copy(getRestingOrientation(sequence.value, plan.yaw));
    if (active && sequence.animate) {
      // Start the new tumble from wherever the die currently rests.
      state.fromQuaternion.copy(group.quaternion);
    }
  }, [active, sequence]);

  // Track the wall-clock start of the fade so the slight scale-down stays
  // synchronized with the CSS opacity fade even after an interrupted roll.
  useLayoutEffect(() => {
    if (phase === "FADING_OUT") {
      if (fadeStartRef.current === null) fadeStartRef.current = wallNow();
    } else {
      fadeStartRef.current = null;
    }
  }, [phase]);

  // If the sequence disappears (ERROR/reset) drop the cached plan.
  useEffect(() => {
    if (sequenceId === null) {
      stateRef.current.plan = null;
      stateRef.current.planSequenceId = null;
    }
  }, [sequenceId]);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const state = stateRef.current;
    const plan =
      state.plan && state.planSequenceId === sequenceId ? state.plan : null;

    if (animating && sequence && plan) {
      const elapsed = wallNow() - sequence.startedAt;
      computeTumbleQuaternion(
        elapsed,
        state.fromQuaternion,
        sequence,
        state.targetQuaternion,
        group.quaternion,
        state.scratch,
      );
      const support = getCubeSupportHeight(group.quaternion, DICE_GEOMETRY.size);
      const pose = evaluateRollPose(plan, elapsed);
      const ground = dicePointToGround(
        pose.x,
        pose.y,
        rotationDegrees,
        projection,
      );
      group.scale.setScalar(1);
      group.position.set(ground.x, pose.lift + support, ground.z);
      return;
    }

    // Settled result held on the board, then fading out with a slight
    // scale reduction around its own centre.
    if (
      sequence &&
      plan &&
      (phase === "RESULT_DISPLAYED" || phase === "FADING_OUT")
    ) {
      const ground = dicePointToGround(
        plan.rest.x,
        plan.rest.y,
        rotationDegrees,
        projection,
      );
      const fade = easeOutCubic(fadeProgressSince(fadeStartRef.current));
      const scale = 1 - (1 - FADE_END_SCALE) * fade;
      group.position.set(
        ground.x,
        (DICE_GEOMETRY.size / 2) * scale,
        ground.z,
      );
      group.quaternion.copy(state.targetQuaternion);
      group.scale.setScalar(scale);
      return;
    }

    // Defensive static pose (the canvas is unmounted outside visible phases).
    const restFace: DiceValue | null = value;
    if (restFace === null) return;
    const staticPose = staticPoses[restFace];
    group.scale.setScalar(1);
    group.position.set(staticPose.x, staticPose.y, staticPose.z);
    group.quaternion.copy(staticPose.quaternion);
  });

  return (
    <group ref={groupRef} visible={visible}>
      <RoundedBox
        args={CUBE_ARGS}
        radius={DICE_GEOMETRY.radius}
        smoothness={DICE_GEOMETRY.smoothness}
        bevelSegments={DICE_GEOMETRY.bevelSegments}
        creaseAngle={DICE_GEOMETRY.creaseAngle}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#fbf4e2" roughness={0.38} metalness={0.03} />
      </RoundedBox>

      {FACE_VALUES.map((face) => {
        const normal = DICE_FACE_NORMALS[face];
        const pips = DICE_PIPS[face];
        const half = DICE_GEOMETRY.size / 2;
        return (
          <group
            key={face}
            position={[normal.x * half, normal.y * half, normal.z * half]}
            quaternion={faceOrientations[face]}
          >
            {pips.map(([x, y], index) => (
              <mesh
                key={`${face}-pip-${index}`}
                geometry={pipGeometry}
                material={pipMaterial}
                position={[x, y, DICE_GEOMETRY.pipHeight * 0.08]}
                rotation={[Math.PI / 2, 0, 0]}
              />
            ))}
          </group>
        );
      })}
    </group>
  );
}

function ContactShadow({
  phase,
  sequence,
  value,
  active,
  visible,
  rotationDegrees,
}: {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  value: DiceValue | null;
  active: boolean;
  visible: boolean;
  rotationDegrees: number;
}) {
  const meshRef = useRef<Mesh>(null);
  const projection = useMemo(() => createBoardProjection(), []);
  const planRef = useRef<{ id: number | null; plan: DiceRollPlan | null }>({
    id: null,
    plan: null,
  });

  const texture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0.58)");
    gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.28)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    return new CanvasTexture(canvas);
  }, []);
  useEffect(
    () => () => {
      texture?.dispose();
    },
    [texture],
  );

  const animating = active && Boolean(sequence?.animate);
  const fadeStartRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (phase === "FADING_OUT") {
      if (fadeStartRef.current === null) fadeStartRef.current = wallNow();
    } else {
      fadeStartRef.current = null;
    }
  }, [phase]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const material = mesh.material as MeshBasicMaterial;
    const cache = planRef.current;

    if (sequence && cache.id !== sequence.id) {
      cache.id = sequence.id;
      cache.plan = createRollPlan(sequence);
    } else if (!sequence && cache.id !== null) {
      cache.id = null;
      cache.plan = null;
    }

    if (animating && sequence && cache.plan) {
      const elapsed = wallNow() - sequence.startedAt;
      const pose = evaluateRollPose(cache.plan, elapsed);
      const ground = dicePointToGround(
        pose.x,
        pose.y,
        rotationDegrees,
        projection,
      );
      const lift = clamp(pose.lift, 0, DICE_MAX_LIFT);
      const scale = 1 + lift * 1.9;
      mesh.position.set(ground.x, 0.004, ground.z);
      mesh.scale.set(scale, scale, 1);
      material.opacity = clamp(0.5 - lift * 0.95, 0.1, 0.5);
      return;
    }

    if (
      sequence &&
      cache.plan &&
      (phase === "RESULT_DISPLAYED" || phase === "FADING_OUT")
    ) {
      const ground = dicePointToGround(
        cache.plan.rest.x,
        cache.plan.rest.y,
        rotationDegrees,
        projection,
      );
      const fade = easeOutCubic(fadeProgressSince(fadeStartRef.current));
      const scale = 1 - (1 - FADE_END_SCALE) * fade;
      mesh.position.set(ground.x, 0.004, ground.z);
      mesh.scale.set(scale, scale, 1);
      material.opacity = clamp(0.42 * (1 - fade), 0, 0.42);
      return;
    }

    let anchor: { x: number; y: number } | null = null;
    if (value !== null) {
      anchor = getDiceStaticAnchor(value);
    }
    if (!anchor) {
      mesh.position.set(0, 0.004, 0);
      mesh.scale.set(1, 1, 1);
      material.opacity = 0.4;
      return;
    }
    const ground = dicePointToGround(
      anchor.x,
      anchor.y,
      rotationDegrees,
      projection,
    );
    mesh.position.set(ground.x, 0.004, ground.z);
    mesh.scale.set(1, 1, 1);
    material.opacity = 0.42;
  });

  if (!texture) return null;
  return (
    <mesh
      ref={meshRef}
      visible={visible}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.004, 0]}
    >
      <planeGeometry args={[0.5, 0.5]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        opacity={0.42}
        toneMapped={false}
      />
    </mesh>
  );
}

function DiceScene({
  phase,
  sequence,
  value,
  active,
  rotationDegrees,
}: {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  value: DiceValue | null;
  active: boolean;
  rotationDegrees: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const visible =
    VISIBLE_PHASES.has(phase) && (value !== null || sequence !== null);

  // Demand mode needs an explicit invalidation whenever the pose changes.
  useEffect(() => {
    invalidate();
  }, [invalidate, phase, rotationDegrees, sequence, value, active]);

  return (
    <>
      <CameraRig />
      <ambientLight intensity={0.82} />
      <hemisphereLight args={["#fff8ea", "#221a3f", 0.55]} />
      <KeyLight />
      <directionalLight position={[-3.2, 2.4, -2.6]} intensity={0.55} color="#c3b3ff" />

      <DiceActor
        phase={phase}
        sequence={sequence}
        value={value}
        active={active}
        visible={visible}
        rotationDegrees={rotationDegrees}
      />
      <ContactShadow
        phase={phase}
        sequence={sequence}
        value={value}
        active={active}
        visible={visible}
        rotationDegrees={rotationDegrees}
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
        <planeGeometry args={[4, 4]} />
        <shadowMaterial transparent opacity={0.32} />
      </mesh>
    </>
  );
}

export default function DiceCanvas({
  phase,
  sequence,
  value,
  maxDpr,
  rotationDegrees = 0,
  onContextLost,
}: DiceCanvasProps) {
  const normalizedRotation = normalizeDegrees(rotationDegrees);
  const active = ANIMATING_PHASES.has(phase) && Boolean(sequence?.animate);
  const fading = phase === "FADING_OUT" && Boolean(sequence?.animate);
  const continuous = active || fading;
  const optionsRef = useRef({ onContextLost });
  optionsRef.current = { onContextLost };
  const detachRef = useRef<(() => void) | null>(null);

  const handleCreated = useCallback((state: RootState) => {
    state.gl.shadowMap.enabled = true;
    state.gl.shadowMap.type = PCFSoftShadowMap;
    const canvas = state.gl.domElement;
    const handleLost = (event: Event) => {
      event.preventDefault();
      optionsRef.current.onContextLost?.();
    };
    canvas.addEventListener("webglcontextlost", handleLost);
    detachRef.current = () => canvas.removeEventListener("webglcontextlost", handleLost);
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
      className="dice-canvas"
      shadows
      dpr={[1, maxDpr]}
      frameloop={continuous ? "always" : "demand"}
      camera={{
        fov: DICE_CAMERA.fov,
        position: [
          DICE_CAMERA.position[0],
          DICE_CAMERA.position[1],
          DICE_CAMERA.position[2],
        ],
        near: DICE_CAMERA.near,
        far: DICE_CAMERA.far,
      }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      }}
      onCreated={handleCreated}
      fallback={null}
    >
      <DiceScene
        phase={phase}
        sequence={sequence}
        value={value}
        active={active}
        rotationDegrees={normalizedRotation}
      />
    </Canvas>
  );
}
