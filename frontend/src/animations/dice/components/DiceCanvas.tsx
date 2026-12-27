/* Three.js scene for the 3D die.
 *
 * Rendering, geometry, lighting and frame-driven motion live here. The scene
 * only reads the authoritative roll sequence supplied by useDiceAnimation; it
 * never picks a dice value. When idle/completed the canvas uses demand-driven
 * rendering so no GPU work happens until the next state change. */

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
import {
  clamp,
  easeInOutCubic,
  easeOutCubic,
  easeOutQuart,
  seededFraction,
} from "../../shared/animationUtils";
import {
  DICE_BOUNCE_SEGMENTS,
  DICE_CAMERA,
  DICE_GEOMETRY,
  DICE_GROUND_Y,
  DICE_PIPS,
  DICE_REST_FACE,
  DICE_TIMING,
  getDiceRestOffset,
  type DiceRollSequence,
  type DiceValue,
} from "../constants/diceConfig";
import {
  DICE_FACE_NORMALS,
  getOrientationForFace,
} from "../utils/diceOrientation";

const FACE_VALUES: readonly DiceValue[] = [1, 2, 3, 4, 5, 6];
const CUBE_ARGS: [number, number, number] = [
  DICE_GEOMETRY.size,
  DICE_GEOMETRY.size,
  DICE_GEOMETRY.size,
];
const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const ACTIVE_PHASES: ReadonlySet<AnimationPhase> = new Set([
  "ROLLING",
  "BOUNCING",
  "SETTLING",
]);

export interface DiceCanvasProps {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  /** Face shown at rest (authoritative value, or null before any roll). */
  value: DiceValue | null;
  maxDpr: number;
  onContextLost?: () => void;
}

function wallNow(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function bounceHeightAt(elapsedMs: number): number {
  for (const segment of DICE_BOUNCE_SEGMENTS) {
    if (elapsedMs >= segment.startMs && elapsedMs < segment.endMs) {
      const progress = (elapsedMs - segment.startMs) / (segment.endMs - segment.startMs);
      return segment.height * 4 * progress * (1 - progress);
    }
  }
  return 0;
}

interface TumbleScratch {
  q: Quaternion;
  spin: Quaternion;
  tmp: Quaternion;
  settleStart: Quaternion;
}

/**
 * Deterministic tumbling: variable angular velocity around X/Y/Z that
 * decelerates, followed by a quaternion slerp onto the exact target face.
 */
function computePoseQuaternion(
  elapsedMs: number,
  from: Quaternion,
  sequence: DiceRollSequence,
  target: Quaternion,
  out: Quaternion,
  scratch: TumbleScratch,
): void {
  const tumbleProgress = clamp(elapsedMs / DICE_TIMING.tumbleMs, 0, 1);
  const eased = easeOutQuart(tumbleProgress);

  const seed = sequence.id;
  const turnsX = 1.7 + seededFraction(seed, 11 + sequence.value * 7) * 1.3;
  const turnsY = 2.1 + seededFraction(seed, 29 + sequence.value * 11) * 1.5;
  const turnsZ = 1.25 + seededFraction(seed, 47 + sequence.value * 13) * 1.1;
  const signX = seededFraction(seed, 61) > 0.5 ? 1 : -1;
  const signY = seededFraction(seed, 71) > 0.5 ? 1 : -1;
  const signZ = seededFraction(seed, 83) > 0.5 ? 1 : -1;

  scratch.tmp.setFromAxisAngle(X_AXIS, signX * turnsX * Math.PI * 2 * eased);
  scratch.spin.copy(scratch.tmp);
  scratch.tmp.setFromAxisAngle(Y_AXIS, signY * turnsY * Math.PI * 2 * eased);
  scratch.spin.multiply(scratch.tmp);
  scratch.tmp.setFromAxisAngle(Z_AXIS, signZ * turnsZ * Math.PI * 2 * eased);
  scratch.spin.multiply(scratch.tmp);
  scratch.q.copy(scratch.spin).multiply(from);

  if (elapsedMs <= DICE_TIMING.tumbleMs) {
    out.copy(scratch.q);
    return;
  }

  const settleProgress = clamp(
    (elapsedMs - DICE_TIMING.tumbleMs) / DICE_TIMING.settleMs,
    0,
    1,
  );
  if (settleProgress >= 1) {
    out.copy(target);
    return;
  }
  scratch.settleStart.copy(scratch.q);
  out.copy(scratch.settleStart).slerp(target, easeInOutCubic(settleProgress));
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
    light.shadow.camera.left = -2.4;
    light.shadow.camera.right = 2.4;
    light.shadow.camera.top = 2.4;
    light.shadow.camera.bottom = -2.4;
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 16;
    light.shadow.bias = -0.0004;
    light.shadow.radius = 3;
    light.shadow.camera.updateProjectionMatrix();
  }, []);
  return (
    <directionalLight
      ref={lightRef}
      position={[3.4, 5.6, 4.2]}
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
}: {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  value: DiceValue | null;
  active: boolean;
}) {
  const groupRef = useRef<Group>(null);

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

  const restOrientations = useMemo(() => {
    const map = {} as Record<DiceValue, Quaternion>;
    for (const face of FACE_VALUES) map[face] = getOrientationForFace(face);
    return map;
  }, []);

  const animationRef = useRef({
    fromQuaternion: new Quaternion(),
    startPosition: new Vector3(),
    targetQuaternion: new Quaternion(),
    lastSequenceId: null as number | null,
    scratch: {
      q: new Quaternion(),
      spin: new Quaternion(),
      tmp: new Quaternion(),
      settleStart: new Quaternion(),
    },
  });

  const animating = active && Boolean(sequence?.animate);

  useLayoutEffect(() => {
    const group = groupRef.current;
    const state = animationRef.current;
    if (!group || !animating || !sequence) return;
    if (state.lastSequenceId === sequence.id) return;
    // Start the new tumble from wherever the die is currently resting.
    state.lastSequenceId = sequence.id;
    state.fromQuaternion.copy(group.quaternion);
    state.startPosition.set(group.position.x, 0, group.position.z);
    state.targetQuaternion.copy(getOrientationForFace(sequence.value));
  }, [animating, sequence]);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const state = animationRef.current;
    const restFace: DiceValue =
      value ?? (phase === "COMPLETED" && sequence ? sequence.value : DICE_REST_FACE);

    if (animating && sequence) {
      const elapsed = wallNow() - sequence.startedAt;
      computePoseQuaternion(
        elapsed,
        state.fromQuaternion,
        sequence,
        state.targetQuaternion,
        group.quaternion,
        state.scratch,
      );

      const travel = easeOutCubic(clamp(elapsed / DICE_TIMING.tumbleMs, 0, 1));
      const restingOffset = getDiceRestOffset(sequence);
      const x = state.startPosition.x + (restingOffset.x - state.startPosition.x) * travel;
      const z = state.startPosition.z + (restingOffset.z - state.startPosition.z) * travel;
      const y = elapsed >= DICE_TIMING.totalMs ? 0 : bounceHeightAt(elapsed);
      group.position.set(x, y, z);
      return;
    }

    // Static / settled pose (IDLE, COMPLETED, ERROR). Exact deterministic face.
    state.lastSequenceId = null;
    group.quaternion.copy(restOrientations[restFace]);
    if (phase === "COMPLETED" && sequence) {
      const restingOffset = getDiceRestOffset(sequence);
      group.position.set(restingOffset.x, 0, restingOffset.z);
    } else {
      group.position.set(0, 0, 0);
    }
  });

  return (
    <group ref={groupRef}>
      <RoundedBox
        args={CUBE_ARGS}
        radius={DICE_GEOMETRY.radius}
        smoothness={DICE_GEOMETRY.smoothness}
        bevelSegments={DICE_GEOMETRY.bevelSegments}
        creaseAngle={DICE_GEOMETRY.creaseAngle}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#f8f1df" roughness={0.4} metalness={0.04} />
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
  active,
}: {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  active: boolean;
}) {
  const meshRef = useRef<Mesh>(null);
  const startRef = useRef({ x: 0, z: 0 });

  const texture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0.55)");
    gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.26)");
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

  const sequenceId = sequence?.id ?? null;
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (sequenceId !== null) startRef.current = { x: mesh.position.x, z: mesh.position.z };
  }, [sequenceId]);

  const animating = active && Boolean(sequence?.animate);
  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const material = mesh.material as MeshBasicMaterial;

    if (animating && sequence) {
      const elapsed = wallNow() - sequence.startedAt;
      const travel = easeOutCubic(clamp(elapsed / DICE_TIMING.tumbleMs, 0, 1));
      const restingOffset = getDiceRestOffset(sequence);
      const x = startRef.current.x + (restingOffset.x - startRef.current.x) * travel;
      const z = startRef.current.z + (restingOffset.z - startRef.current.z) * travel;
      const height = bounceHeightAt(elapsed);
      const scale = 1 + height * 0.55;
      mesh.position.set(x, DICE_GROUND_Y + 0.004, z);
      mesh.scale.set(scale, scale, 1);
      material.opacity = clamp(0.52 - height * 0.24, 0.14, 0.52);
      return;
    }

    let x = 0;
    let z = 0;
    if (phase === "COMPLETED" && sequence) {
      const restingOffset = getDiceRestOffset(sequence);
      x = restingOffset.x;
      z = restingOffset.z;
    }
    mesh.position.set(x, DICE_GROUND_Y + 0.004, z);
    mesh.scale.set(1, 1, 1);
    material.opacity = 0.52;
  });

  if (!texture) return null;
  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, DICE_GROUND_Y + 0.004, 0]}
    >
      <planeGeometry args={[1.6, 1.6]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        opacity={0.52}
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
}: {
  phase: AnimationPhase;
  sequence: DiceRollSequence | null;
  value: DiceValue | null;
  active: boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);

  // Demand mode needs an explicit invalidation whenever the pose changes.
  useEffect(() => {
    invalidate();
  }, [invalidate, phase, sequence, value, active]);

  return (
    <>
      <CameraRig />
      <ambientLight intensity={0.82} />
      <hemisphereLight args={["#fff8ea", "#221a3f", 0.55]} />
      <KeyLight />
      <directionalLight position={[-3.2, 2.4, -2.6]} intensity={0.55} color="#c3b3ff" />

      <DiceActor phase={phase} sequence={sequence} value={value} active={active} />
      <ContactShadow phase={phase} sequence={sequence} active={active} />

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, DICE_GROUND_Y - 0.002, 0]}
        receiveShadow
      >
        <planeGeometry args={[5.5, 5.5]} />
        <shadowMaterial transparent opacity={0.28} />
      </mesh>
    </>
  );
}

export default function DiceCanvas({
  phase,
  sequence,
  value,
  maxDpr,
  onContextLost,
}: DiceCanvasProps) {
  const active = ACTIVE_PHASES.has(phase) && Boolean(sequence?.animate);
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
      frameloop={active ? "always" : "demand"}
      camera={{
        fov: DICE_CAMERA.fov,
        position: [
          DICE_CAMERA.position[0],
          DICE_CAMERA.position[1],
          DICE_CAMERA.position[2],
        ],
        near: 0.1,
        far: 30,
      }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      }}
      onCreated={handleCreated}
      fallback={null}
    >
      <DiceScene phase={phase} sequence={sequence} value={value} active={active} />
    </Canvas>
  );
}
