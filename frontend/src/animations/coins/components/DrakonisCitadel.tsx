import { useEffect, useMemo } from "react";
import { CatmullRomCurve3, ExtrudeGeometry, Path, Shape, Vector3, type Texture } from "three";

export interface DrakonisCitadelProps {
  width: number;
  depth: number;
  height: number;
  unit: number;
  stoneBump: Texture | null;
  /** Enable detailed terrain around the castle base. */
  enableTerrain: boolean;
  /** Enable additional volcanic features. */
  enableFeatures: boolean;
}

const WING_SHAPE = new Shape();
WING_SHAPE.moveTo(0, 0);
WING_SHAPE.lineTo(1.65, 0.78);
WING_SHAPE.lineTo(1.25, 0.14);
WING_SHAPE.lineTo(2.2, 0.24);
WING_SHAPE.lineTo(1.4, -0.42);
WING_SHAPE.lineTo(0, -0.22);
WING_SHAPE.closePath();

interface TowerProps {
  x: number;
  z: number;
  radius: number;
  height: number;
  unit: number;
  stone: string;
  trim: string;
  bump: Texture | null;
  crenellations?: number;
}

function Bastion({ x, z, radius, height, unit, stone, trim, bump, crenellations = 8 }: TowerProps) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height * 0.38, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 0.78, radius, height * 0.74, 12]} />
        <meshStandardMaterial color={stone} roughness={0.86} metalness={0.12} bumpMap={bump ?? undefined} bumpScale={unit * 0.15} />
      </mesh>
      <mesh position={[0, height * 0.78, 0]} castShadow>
        <cylinderGeometry args={[radius * 1.08, radius * 0.83, unit * 1.7, 12]} />
        <meshStandardMaterial color={trim} roughness={0.54} metalness={0.55} />
      </mesh>
      <mesh position={[0, height * 0.91, 0]} castShadow>
        <coneGeometry args={[radius * 0.94, height * 0.22, 10]} />
        <meshStandardMaterial color="#773c25" roughness={0.66} metalness={0.3} />
      </mesh>
      <mesh position={[0, height * 0.82, 0]}>
        <torusGeometry args={[radius * 0.88, unit * 0.38, 5, 16]} />
        <meshStandardMaterial color={trim} roughness={0.52} metalness={0.6} />
      </mesh>
      {Array.from({ length: crenellations }, (_, index) => {
        const angle = (index / crenellations) * Math.PI * 2;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * radius * 0.88, height * 0.82 + unit * 1.1, Math.sin(angle) * radius * 0.88]}
            rotation={[0, -angle, 0]}
            castShadow
          >
            <boxGeometry args={[unit * 1.5, unit * 2.2, unit * 1.55]} />
            <meshStandardMaterial color={stone} roughness={0.88} bumpMap={bump ?? undefined} bumpScale={unit * 0.12} />
          </mesh>
        );
      })}
      {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((angle) => (
        <mesh
          key={`window-${angle}`}
          position={[Math.cos(angle) * radius * 0.79, height * 0.48, Math.sin(angle) * radius * 0.79]}
          rotation={[0, -angle, 0]}
        >
          <boxGeometry args={[unit * 1.1, height * 0.11, unit * 0.16]} />
          <meshStandardMaterial color="#312017" emissive="#ff5a12" emissiveIntensity={1.15} roughness={0.86} />
        </mesh>
      ))}
    </group>
  );
}

function StoneBlock({ x, y, z, width, height, depth, colour, bump }: {
  x: number; y: number; z: number; width: number; height: number; depth: number; colour: string; bump: Texture | null;
}) {
  return (
    <mesh position={[x, y, z]} castShadow receiveShadow>
      <boxGeometry args={[width, height, depth]} />
      <meshStandardMaterial color={colour} roughness={0.9} metalness={0.08} bumpMap={bump ?? undefined} bumpScale={height * 0.2} />
    </mesh>
  );
}

export default function DrakonisCitadel({ width, depth, height, unit, stoneBump, enableTerrain = true, enableFeatures = true }: DrakonisCitadelProps) {
  const stone = "#594435";
  const lightStone = "#88705a";
  const bronze = "#d28a42";
  const keepWidth = width * 0.48;
  const keepDepth = depth * 0.42;
  const keepHeight = height * 0.43;
  const gateWidth = unit * 6.4;
  const gateHalfWidth = gateWidth * 0.5;
  const gateSpringY = unit * 3.1;
  const gateTopY = gateSpringY + gateHalfWidth;
  const facadeZ = keepDepth * 0.37;
  const facadeDepth = unit * 1.6;
  const facade = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(-keepWidth * 0.5, 0);
    shape.lineTo(keepWidth * 0.5, 0);
    shape.lineTo(keepWidth * 0.5, keepHeight);
    shape.lineTo(-keepWidth * 0.5, keepHeight);
    shape.closePath();
    const opening = new Path();
    opening.moveTo(-gateHalfWidth, 0);
    opening.lineTo(gateHalfWidth, 0);
    opening.lineTo(gateHalfWidth, gateSpringY);
    opening.bezierCurveTo(gateHalfWidth, gateSpringY + gateHalfWidth * 0.62, gateHalfWidth * 0.55, gateTopY, 0, gateTopY);
    opening.bezierCurveTo(-gateHalfWidth * 0.55, gateTopY, -gateHalfWidth, gateSpringY + gateHalfWidth * 0.62, -gateHalfWidth, gateSpringY);
    opening.closePath();
    shape.holes.push(opening);
    return new ExtrudeGeometry(shape, {
      depth: facadeDepth,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: unit * 0.16,
      bevelThickness: unit * 0.14,
    });
  }, [facadeDepth, gateHalfWidth, gateSpringY, gateTopY, keepHeight, keepWidth, unit]);
  useEffect(() => () => facade.dispose(), [facade]);
  const pathGeometry = useMemo(() => Array.from({ length: 8 }, (_, index) => {
    const slabWidth = unit * (3.3 + (index % 3) * 0.42);
    const slabDepth = unit * (2.3 + (index % 2) * 0.38);
    const shape = new Shape();
    shape.moveTo(-slabWidth * 0.5, -slabDepth * 0.38);
    shape.lineTo(-slabWidth * 0.29, -slabDepth * 0.5);
    shape.lineTo(slabWidth * 0.36, -slabDepth * 0.42);
    shape.lineTo(slabWidth * 0.5, -slabDepth * 0.08);
    shape.lineTo(slabWidth * 0.39, slabDepth * 0.42);
    shape.lineTo(-slabWidth * 0.32, slabDepth * 0.5);
    shape.lineTo(-slabWidth * 0.5, slabDepth * 0.17);
    shape.closePath();
    return new ExtrudeGeometry(shape, {
      depth: unit * 0.36,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: unit * 0.12,
      bevelThickness: unit * 0.08,
    });
  }), [unit]);
  useEffect(() => () => pathGeometry.forEach((geometry) => geometry.dispose()), [pathGeometry]);
  const gateCurve = useMemo(() => new CatmullRomCurve3([
    new Vector3(-gateHalfWidth, 0, 0),
    new Vector3(-gateHalfWidth, gateSpringY * 0.55, 0),
    new Vector3(-gateHalfWidth * 0.9, gateSpringY, 0),
    new Vector3(0, gateTopY, 0),
    new Vector3(gateHalfWidth * 0.9, gateSpringY, 0),
    new Vector3(gateHalfWidth, gateSpringY * 0.55, 0),
    new Vector3(gateHalfWidth, 0, 0),
  ]), [gateHalfWidth, gateSpringY, gateTopY]);

  const rocks = [
    [-0.46, -0.34, 0.075, 1.2], [-0.39, 0.39, 0.06, 0.8], [0.43, 0.34, 0.08, 1.35],
    [0.46, -0.28, 0.055, 0.7], [-0.22, -0.48, 0.045, 0.8], [0.18, 0.48, 0.05, 0.9],
    [-0.49, 0.06, 0.052, 1.1], [0.48, 0.04, 0.042, 0.76], [0.08, -0.48, 0.052, 1.15],
  ] as const;

  return (
    <group>
      {/* Irregular basalt outcrops join the buildings without a raised stage. */}
      {rocks.map(([px, pz, size, stretch], index) => (
        <mesh key={`basalt-outcrop-${index}`} position={[px * width, width * size * 0.44, pz * depth]} rotation={[0.13 + index * 0.035, index * 0.71, 0.18]} scale={[1, stretch, 0.86]} castShadow receiveShadow>
          <dodecahedronGeometry args={[width * size, 1]} />
          <meshStandardMaterial color={index % 3 === 0 ? "#343433" : stone} roughness={0.96} metalness={0.04} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.32} />
        </mesh>
      ))}
      {[
        [-0.43, -0.18, 0.11, 0.17], [0.42, 0.16, 0.09, 0.14],
        [-0.24, 0.43, 0.075, 0.12], [0.27, -0.44, 0.085, 0.15],
      ].map(([x, z, radius, peak], index) => (
        <group key={`basalt-spire-${index}`} position={[x * width, 0, z * depth]} rotation={[0.04 * index, index * 0.61, -0.08 * index]}>
          <mesh position={[0, height * peak * 0.5, 0]} castShadow receiveShadow>
            <coneGeometry args={[width * radius, height * peak, 6 + index]} />
          <meshStandardMaterial color={index % 2 ? "#514039" : "#695240"} roughness={0.96} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.28} />
          </mesh>
          <mesh position={[0, height * peak * 0.82, 0]}>
            <coneGeometry args={[width * radius * 0.34, height * peak * 0.4, 6 + index]} />
          <meshStandardMaterial color="#ff6c1a" emissive="#ff3908" emissiveIntensity={1.45} roughness={0.72} />
          </mesh>
        </group>
      ))}

      {/* Three structural masses leave the central arched passage physically open. */}
      {/* Enhanced terrain and volcanic features around the castle base. */}
      {enableTerrain && [
        // Additional basalt outcrops near the keep base
        { x: -keepWidth * 0.3, z: -keepDepth * 0.3, size: 1.1, stretch: 1.2, rotationY: 0.1 },
        { x: keepWidth * 0.3, z: -keepDepth * 0.3, size: 1.0, stretch: 1.1, rotationY: -0.1 },
        { x: -keepWidth * 0.35, z: keepDepth * 0.25, size: 1.3, stretch: 1.0, rotationY: 0.15 },
        { x: keepWidth * 0.35, z: keepDepth * 0.25, size: 1.2, stretch: 1.1, rotationY: -0.15 },
      ].map((props, index) => (
        <mesh key={`terrain-outcrop-${index}`} position={[props.x * width, width * props.size * 0.44, props.z * depth]} rotation={[0.13 + index * 0.035, index * 0.71, 0.18]} scale={[1, props.stretch, 0.86]} castShadow receiveShadow>
          <dodecahedronGeometry args={[width * props.size, 1]} />
          <meshStandardMaterial color={index % 3 === 0 ? "#343433" : stone} roughness={0.96} metalness={0.04} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.32} />
        </mesh>
      ))}
      {enableFeatures && [
        // Small lava rock formations
        { x: -keepWidth * 0.4, z: -keepDepth * 0.4, size: 0.9, height: 1.0 },
        { x: keepWidth * 0.4, z: -keepDepth * 0.4, size: 0.8, height: 1.1 },
        { x: -keepWidth * 0.38, z: keepDepth * 0.35, size: 1.0, height: 0.9 },
        { x: keepWidth * 0.38, z: keepDepth * 0.35, size: 0.9, height: 1.2 },
      ].map((props, index) => (
        <group
          key={`lava-formation-${index}`}
          position={[props.x * width, 0, props.z * depth]}
          rotation={[0.04 * index, index * 0.61, -0.08 * index]}
        >
          <mesh
            position={[0, height * props.height * 0.5, 0]}
            castShadow
            receiveShadow
          >
            <coneGeometry args={[width * props.size, height * props.height, 6 + index]} />
            <meshStandardMaterial
              color={index % 2 ? "#514039" : "#695240"}
              roughness={0.96}
              bumpMap={stoneBump ?? undefined}
              bumpScale={unit * 0.28}
            />
          </mesh>
          <mesh position={[0, height * props.height * 0.82, 0]}>
            <coneGeometry args={[width * props.size * 0.34, height * props.height * 0.4, 6 + index]} />
            <meshStandardMaterial
              color="#ff6c1a"
              emissive="#ff3908"
              emissiveIntensity={1.45}
              roughness={0.72}
            />
          </mesh>
        </group>
      ))}

      <mesh position={[0, (gateTopY + keepHeight) * 0.5, -facadeDepth * 0.15]} castShadow receiveShadow>
        <boxGeometry args={[gateWidth, keepHeight - gateTopY, keepDepth * 0.72]} />
        <meshStandardMaterial color={stone} roughness={0.92} metalness={0.08} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.35} />
      </mesh>
      <mesh geometry={facade} position={[0, 0, facadeZ]} castShadow receiveShadow>
        <meshStandardMaterial color={lightStone} roughness={0.86} metalness={0.11} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.24} />
      </mesh>
      {[0.18, 0.35, 0.52, 0.69].flatMap((ratio, row) => Array.from({ length: 7 }, (_, column) => {
        const blockWidth = keepWidth * 0.128;
        const stagger = row % 2 ? blockWidth * 0.48 : 0;
        const x = -keepWidth * 0.43 + column * blockWidth + stagger;
        if (Math.abs(x) < gateHalfWidth + blockWidth * 0.54 && keepHeight * ratio < gateTopY + unit * 0.6) return null;
        return (
          <StoneBlock
            key={`masonry-${row}-${column}`}
            x={x}
            y={keepHeight * ratio}
            z={facadeZ + facadeDepth + unit * 0.28}
            width={blockWidth * 0.94}
            height={keepHeight * 0.105}
            depth={unit * 0.68}
            colour={(row + column) % 4 === 0 ? lightStone : stone}
            bump={stoneBump}
          />
        );
      }))}

      {/* Four towers have separate heights, crenellations, windows, roofs and bronze bands. */}
      <Bastion x={-keepWidth * 0.55} z={-keepDepth * 0.46} radius={width * 0.092} height={height * 0.54} unit={unit} stone={lightStone} trim={bronze} bump={stoneBump} />
      <Bastion x={keepWidth * 0.55} z={-keepDepth * 0.46} radius={width * 0.086} height={height * 0.5} unit={unit} stone={stone} trim={bronze} bump={stoneBump} crenellations={7} />
      <Bastion x={-keepWidth * 0.56} z={keepDepth * 0.45} radius={width * 0.074} height={height * 0.45} unit={unit} stone={stone} trim="#80613c" bump={stoneBump} crenellations={7} />
      <Bastion x={keepWidth * 0.56} z={keepDepth * 0.45} radius={width * 0.073} height={height * 0.42} unit={unit} stone={lightStone} trim="#80613c" bump={stoneBump} crenellations={6} />

      {/* Recessed gate, carved arch, bronze portcullis and approach stairs. */}
      <mesh position={[0, gateSpringY, facadeZ + facadeDepth + unit * 0.35]}>
        <tubeGeometry args={[gateCurve, 24, unit * 0.65, 8, false]} />
        <meshStandardMaterial color={bronze} roughness={0.53} metalness={0.64} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={`gate-jamb-${side}`} position={[side * (gateHalfWidth + unit * 0.72), 0, facadeZ + facadeDepth * 0.7]}>
          <mesh position={[0, gateSpringY * 0.48, 0]} castShadow>
            <boxGeometry args={[unit * 1.5, gateSpringY * 0.96, facadeDepth * 1.7]} />
            <meshStandardMaterial color={lightStone} roughness={0.84} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.18} />
          </mesh>
          <mesh position={[0, gateSpringY + unit * 0.65, facadeDepth * 0.5]}>
            <boxGeometry args={[unit * 2.2, unit * 1.3, facadeDepth * 2]} />
            <meshStandardMaterial color={bronze} roughness={0.56} metalness={0.48} />
          </mesh>
        </group>
      ))}
      {[-2, -1, 0, 1, 2].map((index) => (
        <mesh key={`portcullis-${index}`} position={[index * unit * 1.18, gateSpringY * 0.55, facadeZ + facadeDepth * 0.76]}>
          <boxGeometry args={[unit * 0.22, gateSpringY * 0.9, unit * 0.12]} />
          <meshStandardMaterial color="#9c7544" roughness={0.5} metalness={0.65} />
        </mesh>
      ))}
      {Array.from({ length: 5 }, (_, step) => (
        <mesh key={`entry-step-${step}`} position={[0, unit * (step + 0.35) * 0.62, keepDepth * (0.78 - step * 0.06)]} castShadow receiveShadow>
          <boxGeometry args={[unit * (10.8 - step * 1.25), unit * 0.65, unit * 1.35]} />
          <meshStandardMaterial color={step % 2 ? stone : lightStone} roughness={0.88} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.14} />
        </mesh>
      ))}
      {/* Individual irregular paving stones extend the stairway into the terrain. */}
      {pathGeometry.map((geometry, index) => (
        <mesh
          key={`approach-paver-${index}`}
          geometry={geometry}
          position={[(index % 2 ? 0.72 : -0.62) * unit, unit * 0.08, depth * (0.73 + index * 0.025)]}
          rotation={[-Math.PI / 2, 0, (index % 3 - 1) * 0.04]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={index % 3 === 0 ? "#9b8466" : lightStone} roughness={0.87} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.15} />
        </mesh>
      ))}

      {/* Low curtain walls, parapets and a bridge bind the towers to the keep. */}
      {[-1, 1].map((side) => (
        <group key={`curtain-wall-${side}`}>
          <mesh position={[side * keepWidth * 0.69, height * 0.19, 0]} castShadow>
            <boxGeometry args={[unit * 2, height * 0.34, keepDepth * 0.8]} />
            <meshStandardMaterial color={stone} roughness={0.91} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.18} />
          </mesh>
          <mesh position={[side * keepWidth * 0.69, height * 0.37, 0]}>
            <boxGeometry args={[unit * 3.6, unit * 1.6, keepDepth * 0.88]} />
            <meshStandardMaterial color={lightStone} roughness={0.86} />
          </mesh>
          <mesh position={[side * keepWidth * 0.35, height * 0.24, -keepDepth * 0.75]} castShadow>
            <boxGeometry args={[keepWidth * 0.38, unit * 1.1, unit * 2.2]} />
            <meshStandardMaterial color="#514d47" roughness={0.9} />
          </mesh>
          <mesh position={[side * keepWidth * 0.35, height * 0.2, -keepDepth * 0.75]}>
            <torusGeometry args={[unit * 2.3, unit * 0.46, 5, 12, Math.PI]} />
            <meshStandardMaterial color={bronze} roughness={0.58} metalness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Dragon guardian relief above the gate, with metal wings and ember eyes. */}
      <group position={[0, keepHeight * 0.76, keepDepth * 0.56]} scale={unit * 1.75}>
        <mesh position={[0, 0.15, 0]} castShadow>
          <sphereGeometry args={[0.42, 12, 9]} />
          <meshStandardMaterial color="#94643b" roughness={0.62} metalness={0.58} />
        </mesh>
        <mesh position={[0, 0.64, 0.1]} castShadow>
          <sphereGeometry args={[0.25, 10, 8]} />
          <meshStandardMaterial color="#b27a3e" roughness={0.58} metalness={0.5} />
        </mesh>
        {[-1, 1].map((side) => (
          <group key={`guardian-wing-${side}`} scale={[side, 1, 1]}>
            <mesh position={[0.55, 0.21, -0.06]} castShadow>
              <shapeGeometry args={[WING_SHAPE]} />
              <meshStandardMaterial color="#725038" roughness={0.74} metalness={0.42} side={2} />
            </mesh>
            <mesh position={[0.12, 0.68, 0.34]}>
              <sphereGeometry args={[0.052, 8, 6]} />
              <meshStandardMaterial color="#ff7b17" emissive="#ff3c08" emissiveIntensity={2.2} roughness={0.25} />
            </mesh>
          </group>
        ))}
        {[-1, 1].map((side) => (
          <mesh key={`guardian-horn-${side}`} position={[side * 0.17, 0.89, 0]} rotation={[0, 0, side * -0.32]}>
            <coneGeometry args={[0.065, 0.28, 7]} />
            <meshStandardMaterial color="#b27a3e" roughness={0.55} metalness={0.55} />
          </mesh>
        ))}
      </group>

      {/* Fractured lava seams and a ruined volcanic watch shrine. */}
      {[
        { x: -width * 0.33, z: depth * 0.47, length: width * 0.2, angle: 0.2 },
        { x: width * 0.35, z: depth * 0.41, length: width * 0.17, angle: -0.46 },
        { x: -width * 0.35, z: -depth * 0.36, length: width * 0.15, angle: -0.62 },
        { x: width * 0.33, z: -depth * 0.36, length: width * 0.13, angle: 0.58 },
      ].map((seam, index) => (
        <mesh key={`molten-fissure-${index}`} position={[seam.x, unit * 0.2, seam.z]} rotation={[0, seam.angle, 0]}>
          <boxGeometry args={[seam.length, unit * 0.48, unit * 2.35]} />
          <meshStandardMaterial color="#ff721e" emissive="#ff3505" emissiveIntensity={2.15} roughness={0.6} metalness={0.04} />
        </mesh>
      ))}
      <group position={[width * 0.34, unit * 0.35, -depth * 0.35]}>
        <mesh position={[0, height * 0.14, 0]} castShadow>
          <cylinderGeometry args={[unit * 3.7, unit * 4.8, height * 0.28, 8]} />
          <meshStandardMaterial color="#3d3b38" roughness={0.95} bumpMap={stoneBump ?? undefined} bumpScale={unit * 0.32} />
        </mesh>
        <mesh position={[0, height * 0.31, 0]}>
          <coneGeometry args={[unit * 3.2, height * 0.16, 7]} />
          <meshStandardMaterial color="#66553d" roughness={0.78} metalness={0.18} />
        </mesh>
        <mesh position={[0, height * 0.42, 0]}>
          <sphereGeometry args={[unit * 1.15, 10, 8]} />
          <meshStandardMaterial color="#ff671d" emissive="#f0470e" emissiveIntensity={1.9} roughness={0.32} />
        </mesh>
      </group>

      {/* Sparse embers remain low and local to the lava cracks. */}
      {[
        [-0.29, 0.34, 0.09], [0.31, 0.38, 0.06], [-0.38, -0.3, 0.07], [0.29, -0.37, 0.08],
      ].map(([x, z, size], index) => (
        <mesh key={`ember-${index}`} position={[x * width, unit * (3 + index * 0.7), z * depth]}>
          <sphereGeometry args={[unit * size * 2, 7, 6]} />
          <meshBasicMaterial color="#ff7824" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
