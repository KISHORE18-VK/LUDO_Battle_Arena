/* Character collectible miniatures: registry, real GLB assets on disk, 3D
 * board transforms, authoritative per-cell paths and the DOM interaction
 * contract that keeps existing token hooks working around the 3D overlay. */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import Board from "@/components/Board";
import {
  ALL_CHARACTERS,
  CHARACTER_COIN_RING_RADIUS,
  CHARACTER_ROLES,
  CHARACTER_ROLE_ANIMATION_HINTS,
  CHARACTER_ROLE_BY_TOKEN_INDEX,
  CHARACTER_ROLE_LABELS,
  COIN_CAMERA,
  COIN_LAYOUT,
  COIN_MOVEMENT,
  HOUSE_CHARACTERS,
  MOVEMENT_EVENT_TYPES,
  baseSlotBoardPoint,
  characterAssetUrl,
  characterForHouseIndex,
  characterForRole,
  characterForToken,
  characterForTokenView,
  coinBoardToGround,
  coinModelScale,
  coinMoveDurationMs,
  createCoinBoardProjection,
  createCoinPath,
  evaluateCoinMove,
  findStateToken,
  houseIdForIndex,
  isMovementEvent,
  lerpGround,
  originBoardPoint,
  readMoveSteps,
  resolveCoinMove,
  roleForTokenIndex,
  stepBoardPoint,
  tokenMatchesMoveDestination,
  type CharacterCoinCanvasProps,
  type CharacterCoinActor,
  type CharacterModelContract,
  type CoinMovementSequence,
  type CoinPath,
} from "@/animations/coins";
import { projectPointToBoard } from "@/animations/dice/utils/boardProjection";
import { HOME_LANE_LENGTH, HOUSES, LANE_PROGRESS_OFFSET, TRACK_CELL_COUNT } from "@/game/board";
import {
  createLocalMatch,
  localMove,
  localMoveSteps,
  localRoll,
  mulberry32,
} from "@/game/localEngine";
import { laneCellAt } from "@/features/game/board/homeLaneLayout";
import { trackCellAt } from "@/features/game/board/boardLayout";
import { HOUSE_GEOMETRIES } from "@/features/game/board/boardGeometry";
import type {
  HouseId,
  MatchView,
  MoveRoute,
  TokenView,
  MoveStepView,
} from "@/types";
import fixture from "./fixtures/backendViews.json";

const shared = vi.hoisted(() => ({ webgl: true, reducedMotion: false }));

vi.mock("@/animations/shared/animationUtils", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/animations/shared/animationUtils")>();
  return {
    ...actual,
    isWebGLAvailable: () => shared.webgl,
    prefersReducedMotion: () => shared.reducedMotion,
    getAdaptiveDpr: () => 1,
  };
});

vi.mock("@/animations/coins/components/CharacterCoinCanvas", () => ({
  default: ({ actors, sequence, phase, maxDpr }: CharacterCoinCanvasProps) => {
    const summary = actors.map((actor) => ({
      tokenId: actor.tokenId,
      teamId: actor.teamId,
      houseIndex: actor.houseIndex,
      tokenIndex: actor.tokenIndex,
      tokenState: actor.tokenState,
      kind: actor.kind,
      x: actor.x,
      y: actor.y,
      scale: actor.scale,
      movable: actor.movable,
      selected: actor.selected,
      moved: actor.moved,
      captured: actor.captured,
      finished: actor.finished,
      colourHex: actor.colourHex,
    }));
    return (
      <div
        data-testid="mock-coin-canvas"
        data-phase={phase}
        data-sequence-id={sequence ? String(sequence.id) : ""}
        data-sequence-token-id={sequence?.tokenId ?? ""}
        data-sequence-steps={sequence ? String(sequence.steps.length) : ""}
        data-max-dpr={String(maxDpr)}
        data-actor-count={String(actors.length)}
        data-actors={JSON.stringify(summary)}
      />
    );
  },
}));

interface FixtureShape {
  started: MatchView;
  rolled: { match: MatchView };
}

const views = fixture as unknown as FixtureShape;
const HOUSE_IDS: HouseId[] = [
  "VALKYRIE",
  "DRAKONIS",
  "NORTHWOLF",
  "ELDERGROVE",
  "ARCANUM",
  "IRONCLAD",
];

const PUBLIC_DIR = resolve(process.cwd(), "public");
const BOARD_SOURCE = readFileSync(
  resolve(process.cwd(), "src/features/game/board/Board.tsx"),
  "utf8",
);
const HOUSE_COIN_SOURCE = readFileSync(
  resolve(process.cwd(), "src/animations/coins/HouseCharacterCoin.tsx"),
  "utf8",
);

afterEach(() => {
  shared.webgl = true;
  shared.reducedMotion = false;
});

function makeTeams() {
  return HOUSES.map((house) => ({
    id: `team_${house.index + 1}`,
    name: house.name,
    house_index: house.index,
    colour_hex: house.colourHex,
    tokens: [0, 1, 2, 3].map<TokenView>((index) => ({
      id: `team_${house.index + 1}:token:${index}`,
      index,
      team_id: `team_${house.index + 1}`,
      state: "BASE",
      progress: null,
      cell: null,
    })),
  }));
}

/* --------------------------- GLB file parsing --------------------------- */

interface GltfAccessor {
  bufferView?: number;
  componentType?: number;
  count?: number;
  type?: string;
  min?: number[];
  max?: number[];
}

interface GltfPrimitive {
  attributes?: { POSITION?: number; [key: string]: number | undefined };
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfMaterial {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    metallicFactor?: number;
    roughnessFactor?: number;
  };
  emissiveFactor?: number[];
  alphaMode?: string;
  doubleSided?: boolean;
  extensions?: Record<string, unknown>;
}

interface NodeExtras {
  characterId?: string;
  houseId?: string;
  role?: string;
  format?: string;
  bounds?: { min?: number[]; max?: number[] };
  height?: number;
  up?: string;
  facing?: string;
  origin?: string;
  modelStats?: {
    vertices?: number;
    triangles?: number;
    materials?: number;
    primitives?: number;
  };
}

interface GltfJson {
  asset?: { version?: string; generator?: string };
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: Array<{ name?: string; mesh?: number; extras?: NodeExtras }>;
  meshes?: Array<{ primitives?: GltfPrimitive[] }>;
  accessors?: GltfAccessor[];
  buffers?: Array<{ byteLength?: number; uri?: string }>;
  bufferViews?: Array<{ buffer?: number; byteLength?: number; byteOffset?: number }>;
  materials?: GltfMaterial[];
  extensionsUsed?: string[];
}

interface ParsedGlb {
  json: GltfJson;
  binLength: number;
  size: number;
  sha256: string;
  vertices: number;
  triangles: number;
  primitives: number;
  min: [number, number, number];
  max: [number, number, number];
}

function parseGlb(path: string): ParsedGlb {
  const buffer = readFileSync(path);
  // 12-byte header: magic "glTF", version 2, total length.
  expect(buffer.subarray(0, 4).toString("ascii")).toBe("glTF");
  expect(buffer.readUInt32LE(4)).toBe(2);
  expect(buffer.readUInt32LE(8)).toBe(buffer.length);

  let offset = 12;
  let json: GltfJson | null = null;
  let binLength = 0;
  let chunkIndex = 0;
  while (offset + 8 <= buffer.length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    expect(start + chunkLength).toBeLessThanOrEqual(buffer.length);
    expect(chunkLength % 4).toBe(0);
    if (chunkIndex === 0) {
      expect(chunkType).toBe(0x4e4f534a); // JSON
      json = JSON.parse(
        buffer.subarray(start, start + chunkLength).toString("utf8"),
      ) as GltfJson;
    } else if (chunkType === 0x004e4942) {
      // BIN
      binLength = chunkLength;
    }
    offset = start + chunkLength;
    chunkIndex += 1;
  }
  expect(offset).toBe(buffer.length);
  expect(chunkIndex).toBe(2);
  expect(json).not.toBeNull();
  expect(binLength).toBeGreaterThan(0);
  const gltf = json as GltfJson;

  expect(gltf.asset?.version).toBe("2.0");
  expect(gltf.asset?.generator).toContain("Ludo Battle Arena");
  expect(gltf.extensionsUsed).toContain("KHR_materials_emissive_strength");
  expect(gltf.buffers).toHaveLength(1);
  expect(gltf.buffers?.[0]?.uri).toBeUndefined();
  expect(gltf.buffers?.[0]?.byteLength).toBeLessThanOrEqual(binLength);
  expect(gltf.buffers?.[0]?.byteLength ?? 0).toBeGreaterThan(binLength - 4);

  expect(gltf.scene).toBe(0);
  expect(gltf.scenes?.[0]?.nodes).toContain(0);
  expect(gltf.nodes).toHaveLength(1);
  expect(gltf.nodes?.[0]?.mesh).toBe(0);
  expect(gltf.meshes).toHaveLength(1);

  const accessors = gltf.accessors ?? [];
  const materials = gltf.materials ?? [];
  const primitives = gltf.meshes?.[0]?.primitives ?? [];
  expect(primitives.length).toBeGreaterThanOrEqual(8);

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let vertices = 0;
  let triangles = 0;

  for (const primitive of primitives) {
    expect(primitive.mode === undefined || primitive.mode === 4).toBe(true);
    const positionIndex = primitive.attributes?.POSITION;
    expect(typeof positionIndex).toBe("number");
    const position = accessors[positionIndex as number];
    expect(position).toBeDefined();
    if (!position) continue;
    expect(position.type).toBe("VEC3");
    expect(position.componentType).toBe(5126);
    expect(position.count).toBeGreaterThan(0);
    expect(position.min).toHaveLength(3);
    expect(position.max).toHaveLength(3);
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], position.min![axis]);
      max[axis] = Math.max(max[axis], position.max![axis]);
    }
    vertices += position.count ?? 0;

    const indicesIndex = primitive.indices;
    expect(typeof indicesIndex).toBe("number");
    const indices = accessors[indicesIndex as number];
    expect(indices).toBeDefined();
    if (!indices) continue;
    expect(indices.type).toBe("SCALAR");
    expect([5123, 5125]).toContain(indices.componentType);
    expect((indices.count ?? 0) % 3).toBe(0);
    expect(indices.count ?? 0).toBeGreaterThan(0);
    triangles += (indices.count ?? 0) / 3;

    expect(typeof primitive.material).toBe("number");
    expect(primitive.material as number).toBeLessThan(materials.length);
    expect(position.bufferView ?? -1).toBeLessThan(gltf.bufferViews?.length ?? 0);
    expect(indices.bufferView ?? -1).toBeLessThan(gltf.bufferViews?.length ?? 0);
  }

  for (const material of materials) {
    expect(typeof material.name).toBe("string");
    expect((material.name ?? "").length).toBeGreaterThan(0);
    const pbr = material.pbrMetallicRoughness;
    expect(pbr).toBeDefined();
    if (!pbr) continue;
    expect(pbr.baseColorFactor).toHaveLength(4);
    for (const channel of pbr.baseColorFactor ?? []) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(pbr.metallicFactor ?? 1).toBeGreaterThanOrEqual(0);
    expect(pbr.metallicFactor ?? 1).toBeLessThanOrEqual(1);
    expect(pbr.roughnessFactor ?? 1).toBeGreaterThanOrEqual(0);
    expect(pbr.roughnessFactor ?? 1).toBeLessThanOrEqual(1);
  }

  // Transparent glass must stay translucent; every filename is a real PBR
  // miniature with at least one emissive/rune material for readability.
  for (const material of materials) {
    if (material.name === "glass") {
      expect(material.alphaMode).toBe("BLEND");
      expect(material.pbrMetallicRoughness?.baseColorFactor?.[3]).toBeCloseTo(0.3, 5);
    }
  }
  expect(
    materials.some((material) =>
      (material.emissiveFactor ?? []).some((value) => value > 0),
    ),
  ).toBe(true);

  return {
    json: gltf,
    binLength,
    size: buffer.length,
    sha256: createHash("sha256").update(buffer).digest("hex"),
    vertices,
    triangles,
    primitives: primitives.length,
    min,
    max,
  };
}

/* ------------------------- Registry completeness ------------------------ */

describe("Character miniature registry", () => {
  it("defines exactly 24 unique characters: 6 houses x 4 fixed roles", () => {
    expect(ALL_CHARACTERS).toHaveLength(24);
    expect(new Set(ALL_CHARACTERS.map((character) => character.id)).size).toBe(24);
    expect(new Set(ALL_CHARACTERS.map((character) => character.displayName)).size).toBe(24);
    expect(new Set(ALL_CHARACTERS.map((character) => character.assetPath)).size).toBe(24);
    expect([...CHARACTER_ROLES]).toEqual(["fighter", "wise", "ruler", "healer"]);
    expect([...CHARACTER_ROLE_BY_TOKEN_INDEX]).toEqual(["fighter", "wise", "ruler", "healer"]);
    expect(ALL_CHARACTERS.every((character) => character.assetPath.endsWith(".glb"))).toBe(true);
    expect(ALL_CHARACTERS.every((character) => !character.assetPath.match(/\.(webp|png|svg|jpe?g)$/i))).toBe(true);
  });

  it("derives house identity, colour, role and GLB path from the authoritative house catalogue", () => {
    const expectedContract: CharacterModelContract = {
      format: "glb",
      mimeType: "model/gltf-binary",
      height: 1,
      upAxis: "Y",
      forwardAxis: "+Z",
      origin: "base-centre-y0",
      hasPedestal: true,
      rigged: false,
    };
    for (const house of HOUSES) {
      const roles = HOUSE_CHARACTERS[house.id];
      expect(Object.keys(roles)).toEqual([...CHARACTER_ROLES]);
      CHARACTER_ROLES.forEach((role, tokenIndex) => {
        const character = roles[role];
        expect(character.houseId).toBe(house.id);
        expect(character.houseIndex).toBe(house.index);
        expect(character.houseName).toBe(house.name);
        expect(character.houseColourName).toBe(house.colour);
        expect(character.houseColourHex).toBe(house.colourHex);
        expect(character.role).toBe(role);
        expect(character.roleLabel).toBe(CHARACTER_ROLE_LABELS[role]);
        expect(character.tokenIndex).toBe(tokenIndex);
        expect(character.id).toBe(`${house.id.toLowerCase()}-${role}`);
        expect(character.assetPath).toBe(
          `/assets/characters/${house.id.toLowerCase()}/${role}.glb`,
        );
        expect(character.model).toEqual(expectedContract);
        expect(character.displayName.trim().length).toBeGreaterThan(2);
        expect(character.equipment.length).toBeGreaterThanOrEqual(2);
        expect(character.animation).toEqual(CHARACTER_ROLE_ANIMATION_HINTS[role]);
      });
    }
  });

  it("keeps each house on one consistent gender/species and gives all six houses distinct species", () => {
    const expected: Record<HouseId, { gender: string; species: string; basis: string }> = {
      VALKYRIE: { gender: "female", species: "Valkyrie", basis: "name-identity" },
      DRAKONIS: { gender: "male", species: "Dragonborn", basis: "theme-default-pending-confirmation" },
      NORTHWOLF: { gender: "male", species: "Wolf-kin", basis: "brief-specified" },
      ELDERGROVE: { gender: "female", species: "Dryad", basis: "theme-default-pending-confirmation" },
      ARCANUM: { gender: "female", species: "High Elf", basis: "theme-default-pending-confirmation" },
      IRONCLAD: { gender: "male", species: "Dwarf", basis: "theme-default-pending-confirmation" },
    };
    for (const houseId of HOUSE_IDS) {
      const expectedHouse = expected[houseId];
      for (const role of CHARACTER_ROLES) {
        const character = HOUSE_CHARACTERS[houseId][role];
        expect(character.gender).toBe(expectedHouse.gender);
        expect(character.species).toContain(expectedHouse.species);
        expect(character.genderBasis).toBe(expectedHouse.basis);
      }
    }
    const genders = HOUSE_IDS.map((houseId) => HOUSE_CHARACTERS[houseId].fighter.gender);
    expect(genders.filter((gender) => gender === "female")).toHaveLength(3);
    expect(genders.filter((gender) => gender === "male")).toHaveLength(3);
    expect(new Set(HOUSE_IDS.map((houseId) => HOUSE_CHARACTERS[houseId].fighter.species)).size).toBe(6);
    expect(new Set(HOUSE_IDS.map((houseId) => HOUSE_CHARACTERS[houseId].fighter.speciesId)).size).toBe(6);
  });

  it("gives every role in every house its required 3D equipment identity", () => {
    for (const character of ALL_CHARACTERS) {
      const text = character.equipment.join(" ").toLowerCase();
      if (character.role === "fighter") {
        expect(text).toMatch(/sword/);
        expect(text).toMatch(/shield|armour/);
      } else if (character.role === "wise") {
        expect(text).toMatch(/book|tome/);
      } else if (character.role === "ruler") {
        expect(text).toMatch(/crown/);
        expect(text).toMatch(/scepter/);
        expect(character.displayName.toLowerCase()).toMatch(
          character.gender === "female" ? /queen/ : /king/,
        );
      } else {
        expect(text).toMatch(/potion|elixir/);
        expect(text).toMatch(/satchel|vial/);
      }
    }
    for (const role of CHARACTER_ROLES) {
      const hints = CHARACTER_ROLE_ANIMATION_HINTS[role];
      expect(hints.idle.length).toBeGreaterThan(0);
      expect(hints.move.length).toBeGreaterThan(0);
      expect(hints.selected.length).toBeGreaterThan(0);
    }
  });

  it("maps existing token index 0..3 to fighter, wise, ruler, healer and resolves by house", () => {
    expect(roleForTokenIndex(0)).toBe("fighter");
    expect(roleForTokenIndex(1)).toBe("wise");
    expect(roleForTokenIndex(2)).toBe("ruler");
    expect(roleForTokenIndex(3)).toBe("healer");
    expect(roleForTokenIndex(4)).toBe("fighter");

    for (const house of HOUSES) {
      expect(houseIdForIndex(house.index)).toBe(house.id);
      CHARACTER_ROLES.forEach((role, tokenIndex) => {
        const byToken = characterForToken(house.id, tokenIndex);
        expect(byToken.role).toBe(role);
        expect(byToken.houseId).toBe(house.id);
        expect(characterForHouseIndex(house.index, tokenIndex)).toEqual(byToken);
        expect(characterForTokenView(house.id, { index: tokenIndex })).toEqual(byToken);
        expect(characterForRole(house.id, role)).toEqual(byToken);
        expect(characterAssetUrl(house.id, role)).toBe(byToken.assetPath);
      });
    }
    expect(characterForHouseIndex(99, 2)).toEqual(HOUSE_CHARACTERS.VALKYRIE.ruler);
    expect(characterForHouseIndex(-1, 0)).toEqual(HOUSE_CHARACTERS.VALKYRIE.fighter);
  });
});

/* --------------------------- Assets on disk --------------------------- */

describe("Real 3D character GLB assets", () => {
  it("ships exactly 24 unique normalized GLB miniatures at the documented house/role paths", () => {
    const root = `${PUBLIC_DIR}/assets/characters`;
    const houseFolders = readdirSync(root).sort();
    expect(houseFolders).toEqual([...HOUSE_IDS].map((id) => id.toLowerCase()).sort());

    const hashes = new Set<string>();
    for (const character of ALL_CHARACTERS) {
      const file = `${PUBLIC_DIR}${character.assetPath}`;
      expect(existsSync(file), `missing asset ${character.assetPath}`).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(150_000);
      expect(statSync(file).size).toBeLessThan(1_500_000);

      const parsed = parseGlb(file);
      expect(parsed.size).toBeGreaterThan(150_000);
      expect(parsed.triangles).toBeGreaterThan(6_000);
      expect(parsed.vertices).toBeGreaterThan(2_000);
      expect(parsed.primitives).toBeGreaterThanOrEqual(8);
      hashes.add(parsed.sha256);

      const node = parsed.json.nodes?.[0];
      const extras = node?.extras;
      expect(extras).toBeDefined();
      expect(extras?.characterId).toBe(character.id);
      expect(extras?.houseId).toBe(character.houseId);
      expect(extras?.role).toBe(character.role);
      expect(extras?.format).toContain("GLB");
      expect(extras?.height).toBe(1);
      expect(extras?.up).toBe("+Y");
      expect(extras?.facing).toBe("+Z");
      expect(extras?.origin).toContain("y=0");
      expect(extras?.modelStats).toMatchObject({
        vertices: parsed.vertices,
        triangles: parsed.triangles,
        materials: parsed.json.materials?.length,
        primitives: parsed.primitives,
      });

      // Normalized to exact height 1.0 with feet/pedestal resting on y = 0.
      expect(parsed.min[1]).toBeGreaterThanOrEqual(-1e-5);
      expect(parsed.min[1]).toBeLessThan(1e-3);
      expect(parsed.max[1]).toBeCloseTo(1, 4);
      expect(parsed.max[1] - parsed.min[1]).toBeCloseTo(1, 3);
      expect(extras?.bounds?.min?.[1]).toBeCloseTo(parsed.min[1], 3);
      expect(extras?.bounds?.max?.[1]).toBeCloseTo(parsed.max[1], 3);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(extras?.bounds?.min?.[axis]).toBeCloseTo(parsed.min[axis], 3);
        expect(extras?.bounds?.max?.[axis]).toBeCloseTo(parsed.max[axis], 3);
      }

      const materials = parsed.json.materials ?? [];
      expect(materials.length).toBeGreaterThanOrEqual(8);
      if (character.role === "healer") {
        expect(materials.some((material) => material.name === "glass")).toBe(true);
      }
      // Metal armour/weapon readings for the five forged/arcane houses. The
      // living-bark Eldergrove house uses organic non-metal materials.
      const maxMetallic = Math.max(
        ...materials.map((material) => material.pbrMetallicRoughness?.metallicFactor ?? 1),
      );
      if (character.houseId !== "ELDERGROVE") {
        expect(maxMetallic).toBeGreaterThanOrEqual(0.6);
      }
    }
    // No house/role reuses another's GLB bytes.
    expect(hashes.size).toBe(24);

    for (const houseId of HOUSE_IDS) {
      const files = readdirSync(`${root}/${houseId.toLowerCase()}`).sort();
      expect(files).toEqual(["fighter.glb", "healer.glb", "ruler.glb", "wise.glb"]);
    }
    // No old cartoon WebP/SVG character fallback art remains on disk.
    const allFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else allFiles.push(path.toLowerCase());
      }
    };
    walk(root);
    expect(allFiles.every((path) => path.endsWith(".glb"))).toBe(true);
  });

  it("keeps hardcoded character asset paths out of board and wrapper components", () => {
    expect(BOARD_SOURCE).toContain("HouseCharacterCoin");
    expect(BOARD_SOURCE).toContain("CharacterCoinLayer");
    expect(BOARD_SOURCE).not.toMatch(/assets\/characters/);
    expect(BOARD_SOURCE).not.toMatch(/\.webp|\.glb/);
    expect(HOUSE_COIN_SOURCE).not.toContain("<image");
    expect(HOUSE_COIN_SOURCE).not.toMatch(/\.webp|\.png|\.jpe?g|\.svg/i);
  });
});

/* ---------------------------- 3D transforms --------------------------- */

describe("Character coin board transforms", () => {
  it("maps board pixels through the shared camera homography onto the y = 0 ground plane", () => {
    const projection = createCoinBoardProjection();
    expect(projection.camera.fov).toBe(COIN_CAMERA.fov);
    expect(projection.camera.position.toArray()).toEqual([...COIN_CAMERA.position]);
    for (const [x, y] of [
      [0, 0],
      [300, 300],
      [600, 600],
      [74.25, 512.5],
      [590, 12],
    ]) {
      const ground = coinBoardToGround(x, y, projection);
      const back = projectPointToBoard(
        new Vector3(ground.x, 0, ground.z),
        projection.camera,
      );
      expect(back.x).toBeCloseTo(x, 3);
      expect(back.y).toBeCloseTo(y, 3);
    }
  });

  it("keeps one consistent miniature scale and ring footprint inside a board cell", () => {
    expect(coinModelScale()).toBe(COIN_LAYOUT.worldHeight);
    expect(coinModelScale()).toBe(0.16);
    expect(coinModelScale(0.25)).toBe(0.25);
    expect(COIN_LAYOUT.finishedRingOuter).toBeLessThan(0.7);
    expect(CHARACTER_COIN_RING_RADIUS).toBeLessThanOrEqual(29.5 / 2 - 1);
    const from = { x: 1, z: -2 };
    const to = { x: 5, z: 6 };
    expect(lerpGround(from, to, 0)).toEqual({ x: 1, z: -2 });
    expect(lerpGround(from, to, 0.5)).toEqual({ x: 3, z: 2 });
    expect(lerpGround(from, to, 1)).toEqual({ x: 5, z: 6 });
  });
});

/* -------------------- Authoritative path animator --------------------- */

const stepMs = COIN_MOVEMENT.stepMs;
const settleMs = COIN_MOVEMENT.settleMs;

function makePath(count: number): CoinPath {
  return {
    from: { x: 40, y: 50 },
    cells: Array.from({ length: count }, (_, index) => ({
      x: 100 + index * 20,
      y: 200 + index * 10,
    })),
    stepMs,
    settleMs,
  };
}

function makeStep(overrides: Partial<MoveStepView> = {}): MoveStepView {
  return {
    state: "MAIN_TRACK",
    progress: 1,
    cell: 1,
    lane_index: null,
    ...overrides,
  };
}

function makeLegalMove(
  overrides: Partial<{
    token_index: number;
    from_state: "BASE" | "MAIN_TRACK" | "HOME_LANE" | "FINISHED";
    from_progress: number | null;
    from_cell: number | null;
    to_progress: number | null;
    to_state: "BASE" | "MAIN_TRACK" | "HOME_LANE" | "FINISHED";
    to_cell: number | null;
    to_lane_index: number | null;
    exits_base: boolean;
    enters_lane: boolean;
    finishes: boolean;
    route: MoveRoute;
  }> = {},
) {
  const tokenIndex = overrides.token_index ?? 0;
  return {
    token_index: tokenIndex,
    token_id: `team_1:token:${tokenIndex}`,
    team_id: "team_1",
    route: "MAIN_TRACK" as MoveRoute,
    from_state: "MAIN_TRACK" as const,
    from_progress: 0,
    from_cell: 0,
    to_state: "MAIN_TRACK" as const,
    to_progress: 3,
    to_cell: 3,
    to_lane_index: null,
    dice_value: 3,
    finishes: false,
    exits_base: false,
    enters_lane: false,
    captures: [],
    ...overrides,
  };
}

describe("Character movement path animator", () => {
  it("lasts N hops plus one landing settle for every dice value 1..6", () => {
    for (let count = 1; count <= 6; count += 1) {
      expect(coinMoveDurationMs(count)).toBe(count * stepMs + settleMs);
    }
    expect(coinMoveDurationMs(1)).toBe(430);
    expect(coinMoveDurationMs(6)).toBe(1330);
  });

  it("visits every authoritative cell centre in order for moves of 1..6 steps without skipping", () => {
    for (let count = 1; count <= 6; count += 1) {
      const path = makePath(count);
      const duration = coinMoveDurationMs(count, path.stepMs, path.settleMs);
      const start = evaluateCoinMove(path, 0);
      expect(start.phase).toBe("travel");
      expect(start.x).toBe(path.from.x);
      expect(start.y).toBe(path.from.y);
      expect(start.lift).toBe(0);
      expect(start.stepIndex).toBe(0);

      // Hop boundary k lands exactly on cells[k - 1] with zero lift.
      for (let hop = 1; hop <= count; hop += 1) {
        const pose = evaluateCoinMove(path, hop * stepMs);
        const target = path.cells[hop - 1];
        expect(pose.x).toBeCloseTo(target.x, 8);
        expect(pose.y).toBeCloseTo(target.y, 8);
        expect(pose.lift).toBeCloseTo(0, 8);
        expect(pose.stretch).toBeCloseTo(0, 8);
        if (hop < count) {
          expect(pose.phase).toBe("travel");
          expect(pose.stepIndex).toBe(hop);
          expect(pose.progress).toBe(0);
        } else {
          expect(pose.phase).toBe("settle");
          expect(pose.stepIndex).toBe(count);
          expect(pose.progress).toBe(0);
        }
      }

      // Mid-hop arc: positive lift/stretch and position strictly between
      // the previous point and the current destination cell.
      for (let hop = 0; hop < count; hop += 1) {
        const mid = evaluateCoinMove(path, (hop + 0.5) * stepMs);
        const from = hop === 0 ? path.from : path.cells[hop - 1];
        const to = path.cells[hop];
        expect(mid.phase).toBe("travel");
        expect(mid.stepIndex).toBe(hop);
        expect(mid.progress).toBeCloseTo(0.5, 8);
        expect(mid.x).toBeCloseTo((from.x + to.x) / 2, 6);
        expect(mid.y).toBeCloseTo((from.y + to.y) / 2, 6);
        expect(mid.lift).toBeCloseTo(COIN_MOVEMENT.hopHeight, 6);
        expect(mid.stretch).toBeCloseTo(COIN_MOVEMENT.airborneStretch, 6);
        expect(mid.squash).toBe(0);
      }

      // Settle: base stays on the final cell, landing bounce/squash decay to rest.
      const midSettle = evaluateCoinMove(path, count * stepMs + settleMs * 0.34);
      const finalCell = path.cells[count - 1];
      expect(midSettle.phase).toBe("settle");
      expect(midSettle.x).toBe(finalCell.x);
      expect(midSettle.y).toBe(finalCell.y);
      expect(midSettle.lift).toBeGreaterThan(0);
      expect(midSettle.lift).toBeLessThanOrEqual(COIN_MOVEMENT.settleBounceHeight);
      expect(midSettle.squash).toBeGreaterThan(0);
      expect(midSettle.squash).toBeLessThanOrEqual(COIN_MOVEMENT.settleSquash);
      expect(midSettle.stretch).toBe(0);

      const done = evaluateCoinMove(path, duration);
      expect(done.phase).toBe("done");
      expect(done.x).toBe(finalCell.x);
      expect(done.y).toBe(finalCell.y);
      expect(done.lift).toBe(0);
      expect(done.squash).toBe(0);
      expect(done.stretch).toBe(0);
      expect(done.stepIndex).toBe(count);
      expect(done.progress).toBe(1);
      expect(evaluateCoinMove(path, duration + 1000).phase).toBe("done");
    }
  });

  it("honours visual start/end overrides (stacked origin and destination) without skipping intermediate cells", () => {
    const base = makePath(3);
    const startOverride = { x: -30, y: -40 };
    const endOverride = { x: 500, y: 510 };
    const path = {
      ...base,
      from: { x: 0, y: 0 },
      cells: base.cells,
    };
    const overrides = { start: startOverride, end: endOverride };
    expect(evaluateCoinMove(path, 0, overrides)).toMatchObject(startOverride);
    const first = evaluateCoinMove(path, stepMs, overrides);
    expect(first.x).toBeCloseTo(path.cells[0].x, 8);
    expect(first.y).toBeCloseTo(path.cells[0].y, 8);
    const second = evaluateCoinMove(path, stepMs * 2, overrides);
    expect(second.x).toBeCloseTo(path.cells[1].x, 8);
    expect(second.y).toBeCloseTo(path.cells[1].y, 8);
    const settle = evaluateCoinMove(path, stepMs * 3 + 10, overrides);
    expect(settle.x).toBe(endOverride.x);
    expect(settle.y).toBe(endOverride.y);
    const done = evaluateCoinMove(path, stepMs * 3 + settleMs, overrides);
    expect(done).toMatchObject({ phase: "done", ...endOverride });
  });

  it("copies path arrays and falls back safely for empty paths", () => {
    const from = { x: 10, y: 20 };
    const cells = [
      { x: 30, y: 40 },
      { x: 50, y: 60 },
    ];
    const path = createCoinPath(from, cells);
    from.x = 999;
    cells[0].x = 888;
    expect(path.from.x).toBe(10);
    expect(path.cells[0].x).toBe(30);
    expect(path.cells).toHaveLength(2);
    expect(evaluateCoinMove({ from: { x: 1, y: 2 }, cells: [] }, 0)).toMatchObject({
      phase: "done",
      x: 1,
      y: 2,
      progress: 1,
      stepIndex: 0,
    });
    expect(
      evaluateCoinMove({ from: { x: 1, y: 2 }, cells: [] }, 0, {
        end: { x: 9, y: 8 },
      }),
    ).toMatchObject({ phase: "done", x: 9, y: 8 });
    expect(evaluateCoinMove(makePath(1), Number.NaN).phase).toBe("travel");
    expect(evaluateCoinMove(makePath(1), -500).x).toBe(40);
  });
});

/* ------------------ Authoritative step / move resolution -------------- */

function makeMoveEvent(type: string, seq: number, payload: Record<string, unknown>) {
  return {
    seq,
    type,
    payload,
    state_version: 1,
    created_at: "2026-12-27T00:00:00+00:00",
  };
}

describe("Authoritative move steps and resolution", () => {
  it("recognises movement events and validates ordered engine steps", () => {
    expect(MOVEMENT_EVENT_TYPES).toEqual([
      "TokenExitedBase",
      "TokenEnteredHomeLane",
      "TokenMoved",
    ]);
    for (const type of MOVEMENT_EVENT_TYPES) {
      const event = makeMoveEvent(type, 1, {
        steps: [makeStep({ state: "MAIN_TRACK", progress: 1, cell: 1 })],
      });
      expect(isMovementEvent(event)).toBe(true);
      expect(readMoveSteps(event)).toEqual([
        { state: "MAIN_TRACK", progress: 1, cell: 1, lane_index: null },
      ]);
    }
    expect(isMovementEvent(makeMoveEvent("DiceRolled", 1, {}))).toBe(false);
    expect(isMovementEvent(makeMoveEvent("TokenFinished", 1, {}))).toBe(false);
    expect(readMoveSteps(makeMoveEvent("TokenMoved", 1, {}))).toBeNull();
    expect(readMoveSteps(makeMoveEvent("TokenMoved", 1, { steps: [] }))).toBeNull();
    expect(readMoveSteps(makeMoveEvent("DiceRolled", 1, { steps: [makeStep()] }))).toBeNull();

    const laneStep = {
      state: "HOME_LANE",
      progress: 75,
      cell: null,
      lane_index: 0,
    };
    const finishedStep = {
      state: "FINISHED",
      progress: 80,
      cell: null,
      lane_index: 5,
    };
    expect(
      readMoveSteps(makeMoveEvent("TokenEnteredHomeLane", 2, { steps: [laneStep] })),
    ).toEqual([laneStep]);
    expect(
      readMoveSteps(makeMoveEvent("TokenMoved", 2, { steps: [finishedStep] })),
    ).toEqual([finishedStep]);

    const invalid: unknown[] = [
      null,
      "steps",
      [{}],
      [{ ...laneStep, progress: Number.NaN }],
      [{ ...laneStep, progress: -1 }],
      [{ ...laneStep, progress: "75" }],
      [{ ...laneStep, cell: 74 }],
      [{ ...laneStep, lane_index: null }],
      [{ ...laneStep, lane_index: Number.NaN }],
      [{ ...finishedStep, lane_index: null }],
      [{ state: "BASE", progress: 0, cell: null, lane_index: null }],
      [{ state: "MAIN_TRACK", progress: 1, lane_index: null }],
      [{ state: "MAIN_TRACK", progress: 1, cell: 1, lane_index: 0 }],
    ];
    for (const steps of invalid) {
      expect(readMoveSteps(makeMoveEvent("TokenMoved", 3, { steps }))).toBeNull();
    }
  });

  it("maps authoritative steps to exact board cell centres through the house geometry", () => {
    for (const house of HOUSES) {
      const track = stepBoardPoint(house.index, makeStep({ cell: 17 }));
      expect(track).toEqual(trackCellAt(17).center);
      const lane = stepBoardPoint(
        house.index,
        makeStep({ state: "HOME_LANE", progress: 77, cell: null, lane_index: 2 }),
      );
      expect(lane).toEqual(laneCellAt(house.index, 2).center);
      const finished = stepBoardPoint(
        house.index,
        makeStep({ state: "FINISHED", progress: 80, cell: null, lane_index: 99 }),
      );
      expect(finished).toEqual(laneCellAt(house.index, HOME_LANE_LENGTH - 1).center);
    }
    expect(baseSlotBoardPoint(3, 2)).toEqual({
      x: HOUSE_GEOMETRIES[3].slots[2].x,
      y: HOUSE_GEOMETRIES[3].slots[2].y,
    });
  });

  it("resolves origins from base slots, track cells and home-lane cells without guessing", () => {
    for (const house of HOUSES) {
      const baseExit = makeMoveEvent("TokenExitedBase", 1, {});
      expect(originBoardPoint(house.index, baseExit, 2)).toEqual(
        baseSlotBoardPoint(house.index, 2),
      );

      const trackEvent = makeMoveEvent("TokenMoved", 1, {
        from_progress: 12,
        from_cell: (house.startCell + 12) % TRACK_CELL_COUNT,
      });
      expect(originBoardPoint(house.index, trackEvent, 0)).toEqual(
        trackCellAt((house.startCell + 12) % TRACK_CELL_COUNT).center,
      );
      const derivedCell = makeMoveEvent("TokenMoved", 1, { from_progress: 12 });
      expect(originBoardPoint(house.index, derivedCell, 0)).toEqual(
        trackCellAt((house.startCell + 12) % TRACK_CELL_COUNT).center,
      );

      const laneEvent = makeMoveEvent("TokenMoved", 1, { from_progress: 77 });
      expect(originBoardPoint(house.index, laneEvent, 0)).toEqual(
        laneCellAt(house.index, 77 - LANE_PROGRESS_OFFSET).center,
      );
      expect(originBoardPoint(house.index, makeMoveEvent("TokenMoved", 1, {}), 0)).toBeNull();
    }
  });

  it("resolves base exits, track moves, lane entry and final finish into ordered cells", () => {
    for (const house of HOUSES) {
      const startCell = house.startCell;
      const exitSteps = [
        { state: "MAIN_TRACK", progress: 0, cell: startCell, lane_index: null },
      ];
      const exitEvent = makeMoveEvent("TokenExitedBase", 10, {
        team_id: "team_1",
        token_id: "team_1:token:0",
        token_index: 0,
        dice: 6,
        from_state: "BASE",
        to_state: "MAIN_TRACK",
        to_progress: 0,
        to_cell: startCell,
        steps: exitSteps,
      });
      const exitMove = resolveCoinMove(house.index, exitEvent);
      expect(exitMove).not.toBeNull();
      expect(exitMove).toMatchObject({
        eventSeq: 10,
        eventType: "TokenExitedBase",
        tokenId: "team_1:token:0",
        teamId: "team_1",
        tokenIndex: 0,
        toState: "MAIN_TRACK",
        toProgress: 0,
        steps: exitSteps,
      });
      expect(exitMove?.from).toEqual(baseSlotBoardPoint(house.index, 0));
      expect(exitMove?.cells).toEqual([trackCellAt(startCell).center]);

      // Normal track move: die 3 from progress 5 -> 6, 7, 8.
      const trackSteps = [6, 7, 8].map((progress) => ({
        state: "MAIN_TRACK",
        progress,
        cell: (startCell + progress) % TRACK_CELL_COUNT,
        lane_index: null,
      }));
      const trackEvent = makeMoveEvent("TokenMoved", 11, {
        team_id: "team_1",
        token_id: "team_1:token:1",
        token_index: 1,
        from_state: "MAIN_TRACK",
        from_progress: 5,
        from_cell: (startCell + 5) % TRACK_CELL_COUNT,
        to_state: "MAIN_TRACK",
        to_progress: 8,
        to_cell: (startCell + 8) % TRACK_CELL_COUNT,
        lane_index: null,
        steps: trackSteps,
      });
      const trackMove = resolveCoinMove(house.index, trackEvent);
      expect(trackMove?.from).toEqual(
        trackCellAt((startCell + 5) % TRACK_CELL_COUNT).center,
      );
      expect(trackMove?.cells).toEqual(
        trackSteps.map((step) => trackCellAt(step.cell).center),
      );

      // Lane entry: progress 72 -> 73,74 track + 75,76 HOME_LANE.
      const laneSteps: MoveStepView[] = [
        ...([73, 74] as const).map((progress) => ({
          state: "MAIN_TRACK",
          progress,
          cell: (startCell + progress) % TRACK_CELL_COUNT,
          lane_index: null,
        })),
        ...([75, 76] as const).map((progress) => ({
          state: "HOME_LANE",
          progress,
          cell: null,
          lane_index: progress - LANE_PROGRESS_OFFSET,
        })),
      ];
      const laneEvent = makeMoveEvent("TokenEnteredHomeLane", 12, {
        team_id: "team_1",
        token_id: "team_1:token:2",
        token_index: 2,
        from_state: "MAIN_TRACK",
        from_progress: 72,
        from_cell: (startCell + 72) % TRACK_CELL_COUNT,
        to_state: "HOME_LANE",
        to_progress: 76,
        lane_index: 1,
        steps: laneSteps,
      });
      const laneMove = resolveCoinMove(house.index, laneEvent);
      expect(laneMove?.cells).toHaveLength(4);
      expect(laneMove?.cells[0]).toEqual(trackCellAt((startCell + 73) % TRACK_CELL_COUNT).center);
      expect(laneMove?.cells[1]).toEqual(trackCellAt((startCell + 74) % TRACK_CELL_COUNT).center);
      expect(laneMove?.cells[2]).toEqual(laneCellAt(house.index, 0).center);
      expect(laneMove?.cells[3]).toEqual(laneCellAt(house.index, 1).center);

      // Final finish: progress 56 -> 57 HOME_LANE -> 62 FINISHED.
      const finishSteps: MoveStepView[] = [
        { state: "HOME_LANE", progress: 57, cell: null, lane_index: 4 },
        { state: "FINISHED", progress: 62, cell: null, lane_index: 5 },
      ];
      const finishEvent = makeMoveEvent("TokenMoved", 13, {
        team_id: "team_1",
        token_id: "team_1:token:3",
        token_index: 3,
        from_state: "HOME_LANE",
        from_progress: 56,
        to_state: "FINISHED",
        to_progress: 62,
        lane_index: 5,
        steps: finishSteps,
      });
      const finishMove = resolveCoinMove(house.index, finishEvent);
      expect(finishMove?.from).toEqual(laneCellAt(house.index, 3).center);
      expect(finishMove?.cells).toEqual([
        laneCellAt(house.index, 4).center,
        laneCellAt(house.index, 5).center,
      ]);
      expect(finishMove?.toState).toBe("FINISHED");
    }
  });

  it("rejects malformed, incomplete or inconsistent move events instead of guessing a route", () => {
    const basePayload = {
      team_id: "team_1",
      token_id: "team_1:token:0",
      token_index: 0,
      from_state: "MAIN_TRACK",
      from_progress: 5,
      from_cell: 5,
      to_state: "MAIN_TRACK",
      to_progress: 6,
      to_cell: 6,
      steps: [{ state: "MAIN_TRACK", progress: 6, cell: 6, lane_index: null }],
    };
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, basePayload))).not.toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("DiceRolled", 1, basePayload))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", Number.NaN, basePayload))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, { ...basePayload, team_id: "" }))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, { ...basePayload, token_id: null }))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, { ...basePayload, from_progress: null }))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, { ...basePayload, steps: [] }))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, { ...basePayload, to_state: "HOME_LANE" }))).toBeNull();
    expect(resolveCoinMove(0, makeMoveEvent("TokenMoved", 1, { ...basePayload, to_progress: 7 }))).toBeNull();
    // Token index falls back only when payload has no usable index.
    const fallback = resolveCoinMove(
      0,
      makeMoveEvent("TokenMoved", 1, { ...basePayload, token_index: undefined }),
      2,
    );
    expect(fallback?.tokenIndex).toBe(2);
  });

  it("matches destination state/progress/cell and finds tokens by team and id", () => {
    const steps = [
      { state: "MAIN_TRACK", progress: 8, cell: 21, lane_index: null },
    ];
    const move = { steps };
    const token: TokenView = {
      id: "team_2:token:1",
      index: 1,
      team_id: "team_2",
      state: "MAIN_TRACK",
      progress: 8,
      cell: 21,
    };
    expect(tokenMatchesMoveDestination(token, move)).toBe(true);
    expect(tokenMatchesMoveDestination({ ...token, state: "HOME_LANE" }, move)).toBe(false);
    expect(tokenMatchesMoveDestination({ ...token, progress: 7 }, move)).toBe(false);
    expect(tokenMatchesMoveDestination({ ...token, cell: 20 }, move)).toBe(false);
    expect(tokenMatchesMoveDestination({ ...token, progress: null }, move)).toBe(false);
    expect(tokenMatchesMoveDestination(token, { steps: [] })).toBe(false);

    const laneMove = {
      steps: [{ state: "FINISHED", progress: 80, cell: null, lane_index: 5 }],
    };
    expect(
      tokenMatchesMoveDestination(
        { ...token, state: "FINISHED", progress: 80, cell: null },
        laneMove,
      ),
    ).toBe(true);

    const team = { id: "team_2", tokens: [token] };
    expect(findStateToken([team], "team_2", "team_2:token:1")).toBe(token);
    expect(findStateToken([team], "team_2", "team_2:token:0")).toBeNull();
    expect(findStateToken([team], "team_9", "team_2:token:1")).toBeNull();
  });

  it("mirrors authoritative engine steps in the local engine for base exit, track, lane entry and finish", () => {
    // Pure step builder across every house (including wrap-around at house 5).
    for (const house of HOUSES) {
      const start = house.startCell;
      expect(
        localMoveSteps(
          makeLegalMove({ exits_base: true, route: "BASE_EXIT", from_progress: null, from_cell: null, to_progress: 0, to_cell: start }),
          house.index,
        ),
      ).toEqual([{ state: "MAIN_TRACK", progress: 0, cell: start, lane_index: null }]);

      expect(
        localMoveSteps(
          makeLegalMove({
            from_progress: 3,
            from_cell: (start + 3) % TRACK_CELL_COUNT,
            to_progress: 8,
            to_cell: (start + 8) % TRACK_CELL_COUNT,
          }),
          house.index,
        ),
      ).toEqual(
        [4, 5, 6, 7, 8].map((progress) => ({
          state: "MAIN_TRACK",
          progress,
          cell: (start + progress) % TRACK_CELL_COUNT,
          lane_index: null,
        })),
      );

      expect(
        localMoveSteps(
          makeLegalMove({
            from_progress: 73,
            from_cell: (start + 73) % TRACK_CELL_COUNT,
            to_progress: 77,
            to_state: "HOME_LANE",
            to_cell: null,
            to_lane_index: 2,
            enters_lane: true,
            route: "ENTER_LANE",
          }),
          house.index,
        ),
      ).toEqual([
        { state: "MAIN_TRACK", progress: 74, cell: (start + 74) % TRACK_CELL_COUNT, lane_index: null },
        { state: "HOME_LANE", progress: 75, cell: null, lane_index: 0 },
        { state: "HOME_LANE", progress: 76, cell: null, lane_index: 1 },
        { state: "HOME_LANE", progress: 77, cell: null, lane_index: 2 },
      ]);

      expect(
        localMoveSteps(
          makeLegalMove({
            from_state: "HOME_LANE",
            from_progress: 76,
            from_cell: null,
            to_state: "FINISHED",
            to_progress: 80,
            to_cell: null,
            to_lane_index: 5,
            finishes: true,
            enters_lane: true,
            route: "ENTER_LANE",
          }),
          house.index,
        ),
      ).toEqual([
        { state: "HOME_LANE", progress: 59, cell: null, lane_index: 2 },
        { state: "HOME_LANE", progress: 60, cell: null, lane_index: 3 },
        { state: "HOME_LANE", progress: 61, cell: null, lane_index: 4 },
        { state: "FINISHED", progress: 62, cell: null, lane_index: 5 },
      ]);

      expect(localMoveSteps(makeLegalMove({ from_progress: null }), house.index)).toEqual([]);
    }

    // Real local engine moves emit ordered steps on their movement events.
    const match = createLocalMatch({
      matchId: "steps_local",
      name: "Steps Arena",
      rng: mulberry32(7),
      teams: [
        { house: "VALKYRIE", name: "Valkyrie", players: [{ name: "Astra" }] },
        { house: "DRAKONIS", name: "Drakonis", players: [{ name: "Boreas" }] },
      ],
    });
    const rolled = localRoll(match, () => 5 / 6); // die 6
    expect(rolled.dice).toBe(6);
    const exitMove = rolled.match.legal_moves.find((move) => move.exits_base)!;
    const moved = localMove(rolled.match, exitMove.token_index, "BASE_EXIT");
    const exitEvent = moved.events.find((event) => event.type === "TokenExitedBase")!;
    expect(exitEvent.payload.steps).toEqual([
      { state: "MAIN_TRACK", progress: 0, cell: HOUSES[0].startCell, lane_index: null },
    ]);
    // Roll again on the bonus opportunity and make a normal track move.
    const bonusRoll = localRoll(moved.match, () => 2.5 / 6); // die 3
    const trackMove = bonusRoll.match.legal_moves.find(
      (move) => move.token_index === exitMove.token_index && move.route === "MAIN_TRACK",
    )!;
    const movedAgain = localMove(bonusRoll.match, exitMove.token_index, "MAIN_TRACK");
    const trackEvent = movedAgain.events.find((event) => event.type === "TokenMoved")!;
    expect(trackEvent.payload.steps).toEqual([
      { state: "MAIN_TRACK", progress: 1, cell: 1, lane_index: null },
      { state: "MAIN_TRACK", progress: 2, cell: 2, lane_index: null },
      { state: "MAIN_TRACK", progress: 3, cell: 3, lane_index: null },
    ]);
    expect(trackMove.to_progress).toBe(3);
  });
});

/* -------------------------- DOM / board contract ----------------------- */

function makeSequence(overrides: Partial<CoinMovementSequence> = {}): CoinMovementSequence {
  const steps: MoveStepView[] = [
    { state: "MAIN_TRACK", progress: 1, cell: 1, lane_index: null },
    { state: "MAIN_TRACK", progress: 2, cell: 2, lane_index: null },
  ];
  return {
    id: 7,
    key: "m:move:5",
    eventSeq: 5,
    eventType: "TokenMoved",
    tokenId: "team_1:token:0",
    teamId: "team_1",
    houseIndex: 0,
    tokenIndex: 0,
    stateVersion: 2,
    steps,
    from: { x: 10, y: 20 },
    cells: [
      { x: 30, y: 40 },
      { x: 50, y: 60 },
    ],
    stepMs,
    settleMs,
    durationMs: coinMoveDurationMs(steps.length),
    startedAt: 1000,
    animate: true,
    ...overrides,
  };
}

function translation(transform: string | null): { x: number; y: number } {
  const match = /translate\(([-\d.]+)\s+([-\d.]+)\)/.exec(transform ?? "");
  expect(match).not.toBeNull();
  return { x: Number(match?.[1]), y: Number(match?.[2]) };
}

describe("HouseCharacterCoin board integration", () => {
  it("renders 24 token hooks for all six houses with registry identity and no flat character art", () => {
    render(<Board teams={makeTeams()} />);
    const tokens = screen.getAllByTestId("token");
    expect(tokens).toHaveLength(24);
    expect(new Set(tokens.map((token) => token.getAttribute("data-character-id"))).size).toBe(24);
    expect(new Set(tokens.map((token) => token.getAttribute("transform"))).size).toBeGreaterThan(6);

    for (const token of tokens) {
      const teamId = token.getAttribute("data-team-id")!;
      const teamIndex = Number(teamId.replace("team_", "")) - 1;
      const house = HOUSES[teamIndex];
      const tokenIndex = Number(token.getAttribute("data-token-index"));
      const expected = HOUSE_CHARACTERS[house.id][CHARACTER_ROLES[tokenIndex]];

      expect(token).toHaveClass("token", "character-coin", `character-coin--${expected.role}`);
      expect(token).not.toHaveClass("token--movable", "token--selected");
      expect(token).toHaveAttribute("data-token-id", `${teamId}:token:${tokenIndex}`);
      expect(token).toHaveAttribute("data-team-id", teamId);
      expect(token).toHaveAttribute("data-token-index", String(tokenIndex));
      expect(token).toHaveAttribute("data-token-state", "BASE");
      expect(token).toHaveAttribute("data-character-id", expected.id);
      expect(token).toHaveAttribute("data-character-role", expected.role);
      expect(token).toHaveAttribute("data-character-gender", expected.gender);
      expect(token).toHaveAttribute("data-character-species", expected.species);
      expect(token).toHaveAttribute("data-character-asset", expected.assetPath);
      expect(token).toHaveAttribute("data-character-display-name", expected.displayName);
      expect(token).toHaveAttribute("data-animation-idle", expected.animation.idle);
      expect(token).toHaveAttribute("data-animation-move", expected.animation.move);
      expect(token).toHaveAttribute("data-animation-selected", expected.animation.selected);
      expect(token).toHaveAttribute("aria-label", `${house.name} token ${tokenIndex + 1} (base)`);
      expect(token).not.toHaveAttribute("role");
      expect(token).not.toHaveAttribute("tabindex");

      // Invisible circular hit target keeps the exact cell protocol.
      const hit = token.querySelector(".character-coin__hit");
      expect(hit).not.toBeNull();
      expect(hit?.tagName.toLowerCase()).toBe("circle");
      expect(Number(hit?.getAttribute("r"))).toBe(CHARACTER_COIN_RING_RADIUS);
      expect(hit?.getAttribute("fill")).toBe("transparent");

      // No replaced bitmap/SVG character or flat token pedestal is rendered.
      expect(token.querySelector("image")).toBeNull();
      expect(token.querySelector("svg")).toBeNull();
      expect(token.querySelector(".character-coin__actor")).toBeNull();
      expect(token.querySelector(".character-coin__pedestal")).toBeNull();

      const label = token.querySelector(".token__label");
      expect(label?.textContent).toBe(String(tokenIndex + 1));
      expect(token.querySelector(".character-coin__finished-ring")).toBeNull();
      expect(token.querySelector(".token-halo")).toBeNull();
    }
  });

  it("preserves movable, selected, captured and moved hooks and keyboard/click activation", () => {
    const onTokenClick = vi.fn();
    render(
      <Board
        teams={views.started.teams}
        legalMoves={views.rolled.match.legal_moves}
        selectedTokenId="team_1:token:0"
        highlightedTokenIds={["team_2:token:1"]}
        lastMovedTokenId="team_1:token:0"
        onTokenClick={onTokenClick}
      />,
    );
    const tokens = screen.getAllByTestId("token");
    const selected = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    expect(selected).toHaveClass(
      "token",
      "character-coin",
      "character-coin--fighter",
      "token--base",
      "token--movable",
      "token--selected",
      "token--moved",
    );
    expect(selected).toHaveAttribute("role", "button");
    expect(selected).toHaveAttribute("tabindex", "0");
    expect(selected).toHaveAttribute("aria-label", "Valkyrie token 1 (base)");
    expect(selected).toHaveAttribute("data-character-asset", "/assets/characters/valkyrie/fighter.glb");
    const halo = selected.querySelector(".token-halo--selected");
    expect(halo).not.toBeNull();
    expect(halo?.getAttribute("stroke")).toBe("#ffe9b0");
    expect(halo?.getAttribute("fill")).toBe("none");
    expect(selected.querySelector("image")).toBeNull();

    const captured = tokens.find((token) => token.getAttribute("data-token-id") === "team_2:token:1")!;
    expect(captured).toHaveClass("character-coin", "token--captured");
    // Movable token that is not selected still gets the house-colour halo hook.
    const movableOther = tokens.find(
      (token) =>
        token.getAttribute("data-token-id") === "team_1:token:1",
    )!;
    expect(movableOther).toHaveClass("token--movable");
    const otherHalo = movableOther.querySelector(".token-halo");
    expect(otherHalo).not.toBeNull();
    expect(otherHalo?.getAttribute("stroke")).toBe("#e63946");
    // A non-movable token has no halo and is not interactive.
    const idle = tokens.find((token) => token.getAttribute("data-token-id") === "team_2:token:0")!;
    expect(idle).not.toHaveAttribute("role");
    expect(idle.querySelector(".token-halo")).toBeNull();

    fireEvent.click(selected);
    expect(onTokenClick).toHaveBeenCalledWith("team_1", 0);
    fireEvent.keyDown(selected, { key: "Enter" });
    expect(onTokenClick).toHaveBeenLastCalledWith("team_1", 0);
    fireEvent.keyDown(selected, { key: " " });
    expect(onTokenClick).toHaveBeenLastCalledWith("team_1", 0);
    fireEvent.keyDown(selected, { key: "Escape" });
    fireEvent.keyDown(idle, { key: "Enter" });
    expect(onTokenClick).toHaveBeenCalledTimes(3);
  });

  it("keeps stacked transforms, lane/finished badges and finished rings without changing token IDs", () => {
    const match = JSON.parse(JSON.stringify(views.started)) as MatchView;
    const team1 = match.teams[0];
    team1.tokens[0] = { ...team1.tokens[0], state: "MAIN_TRACK", progress: 5, cell: 5 };
    team1.tokens[1] = { ...team1.tokens[1], state: "MAIN_TRACK", progress: 5, cell: 5 };
    team1.tokens[2] = { ...team1.tokens[2], state: "HOME_LANE", progress: 77, cell: null };
    team1.tokens[3] = { ...team1.tokens[3], state: "FINISHED", progress: 80, cell: null };

    render(<Board teams={match.teams} />);
    const tokens = screen.getAllByTestId("token");
    const stacked0 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    const stacked1 = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:1")!;
    expect(stacked0.getAttribute("transform")).not.toBe(stacked1.getAttribute("transform"));
    expect(stacked0).toHaveClass("token--track");
    expect(stacked1).toHaveClass("token--track");
    expect(stacked0).toHaveClass("character-coin--fighter");
    expect(stacked1).toHaveClass("character-coin--wise");
    expect(stacked0).toHaveAttribute("data-token-id", "team_1:token:0");
    expect(stacked1).toHaveAttribute("data-token-id", "team_1:token:1");

    const lane = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:2")!;
    expect(lane).toHaveClass("token--lane", "character-coin--ruler");
    expect(lane).toHaveAttribute("data-token-state", "HOME_LANE");
    expect(lane).toHaveAttribute("data-character-asset", "/assets/characters/valkyrie/ruler.glb");
    expect(lane.getAttribute("transform")).toBe(
      `translate(${laneCellAt(0, 2).center.x} ${laneCellAt(0, 2).center.y})`,
    );
    expect(lane.querySelector(".token__label")?.textContent).toBe("3");
    expect(lane.querySelector("image")).toBeNull();

    const finished = tokens.find((token) => token.getAttribute("data-token-id") === "team_1:token:3")!;
    expect(finished).toHaveClass("token--finished", "character-coin--healer");
    expect(finished).toHaveAttribute("data-token-state", "FINISHED");
    expect(finished).toHaveAttribute("data-character-asset", "/assets/characters/valkyrie/healer.glb");
    expect(finished.querySelector(".token__label")?.textContent).toBe("★");
    expect(finished.querySelector(".character-coin__finished-ring")).not.toBeNull();
    expect(finished.querySelector(".character-coin__finished-ring")?.getAttribute("stroke")).toBe("#f7d67a");
    expect(finished.getAttribute("aria-label")).toBe("Valkyrie token 4 (finished)");
    expect(finished.querySelector("image")).toBeNull();
  });

  it("feeds the 3D overlay actors on the exact SVG token anchors with interaction flags", () => {
    const onTokenClick = vi.fn();
    const baseExitMoves = [0, 1, 2, 3].map((tokenIndex) =>
      makeLegalMove({
        token_index: tokenIndex,
        route: "BASE_EXIT",
        from_state: "BASE",
        from_progress: null,
        from_cell: null,
        to_progress: 0,
        to_state: "MAIN_TRACK",
        to_cell: 0,
        exits_base: true,
      }),
    );
    render(
      <Board
        teams={makeTeams()}
        legalMoves={baseExitMoves}
        selectedTokenId="team_1:token:0"
        highlightedTokenIds={["team_2:token:1"]}
        lastMovedTokenId="team_1:token:0"
        onTokenClick={onTokenClick}
      />,
    );
    expect(screen.getByTestId("character-coin-layer")).toHaveAttribute("data-animating", "false");
    const canvas = screen.getByTestId("mock-coin-canvas");
    expect(canvas).toHaveAttribute("data-actor-count", "24");
    expect(canvas).toHaveAttribute("data-max-dpr", "1");
    const actors = JSON.parse(canvas.getAttribute("data-actors") ?? "[]") as CharacterCoinActor[];
    expect(actors).toHaveLength(24);

    const svgTokens = screen.getAllByTestId("token");
    for (const actor of actors) {
      const token = svgTokens.find((node) => node.getAttribute("data-token-id") === actor.tokenId)!;
      expect(token).toBeDefined();
      expect(actor.x).toBeCloseTo(translation(token.getAttribute("transform")).x, 6);
      expect(actor.y).toBeCloseTo(translation(token.getAttribute("transform")).y, 6);
      expect(actor.teamId).toBe(token.getAttribute("data-team-id"));
      expect(actor.tokenIndex).toBe(Number(token.getAttribute("data-token-index")));
      expect(actor.tokenState).toBe(token.getAttribute("data-token-state"));
      expect(actor.kind).toBe(token.classList.contains("token--base") ? "base" : "unexpected");
      expect(actor.colourHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(actor.houseIndex).toBeGreaterThanOrEqual(0);
      expect(actor.houseIndex).toBeLessThan(6);
      expect(actor.movable).toBe(token.classList.contains("token--movable"));
      expect(actor.selected).toBe(token.classList.contains("token--selected"));
      expect(actor.moved).toBe(token.classList.contains("token--moved"));
      expect(actor.captured).toBe(token.classList.contains("token--captured"));
      expect(actor.finished).toBe(false);
    }
    const selected = actors.find((actor) => actor.tokenId === "team_1:token:0")!;
    expect(selected).toMatchObject({
      movable: true,
      selected: true,
      moved: true,
      captured: false,
      houseIndex: 0,
      tokenIndex: 0,
    });
    expect(actors.find((actor) => actor.tokenId === "team_2:token:1")?.captured).toBe(true);
    expect(actors.filter((actor) => actor.movable)).toHaveLength(4);
  });

  it("lays out tokens sharing one start/star cell with distinct scaled anchors and hit targets", () => {
    const teams = makeTeams();
    // Share Valkyrie start cell 0 between team_1 (two tokens) and team_2.
    teams[0].tokens[0] = {
      ...teams[0].tokens[0],
      state: "MAIN_TRACK",
      progress: 0,
      cell: 0,
    };
    teams[0].tokens[1] = {
      ...teams[0].tokens[1],
      state: "MAIN_TRACK",
      progress: 0,
      cell: 0,
    };
    teams[1].tokens[0] = {
      ...teams[1].tokens[0],
      state: "MAIN_TRACK",
      progress: (0 - HOUSES[1].startCell + TRACK_CELL_COUNT) % TRACK_CELL_COUNT,
      cell: 0,
    };
    render(<Board teams={teams} />);

    const tokens = screen.getAllByTestId("token");
    const shared = tokens.filter((token) => token.getAttribute("data-cell") === "0");
    expect(shared).toHaveLength(3);
    expect(new Set(shared.map((token) => token.getAttribute("transform"))).size).toBe(3);

    const canvas = screen.getByTestId("mock-coin-canvas");
    const actors = JSON.parse(canvas.getAttribute("data-actors") ?? "[]") as CharacterCoinActor[];
    for (const token of shared) {
      const tokenId = token.getAttribute("data-token-id")!;
      const actor = actors.find((candidate) => candidate.tokenId === tokenId)!;
      expect(actor.scale).toBeLessThan(1);
      expect(actor.x).toBeCloseTo(translation(token.getAttribute("transform")).x, 6);
      expect(actor.y).toBeCloseTo(translation(token.getAttribute("transform")).y, 6);
      const hit = token.querySelector(".character-coin__hit");
      expect(Number(hit?.getAttribute("r"))).toBeCloseTo(
        CHARACTER_COIN_RING_RADIUS * actor.scale,
        6,
      );
      expect(
        token.querySelector(".character-coin__badge")?.getAttribute("transform"),
      ).toContain("scale(");
    }
  });

  it("renders the overlay only when WebGL is available and never substitutes placeholder art", () => {
    shared.webgl = false;
    const { unmount } = render(<Board teams={makeTeams()} />);
    expect(screen.queryByTestId("character-coin-layer")).toBeNull();
    expect(screen.queryByTestId("mock-coin-canvas")).toBeNull();
    expect(screen.getAllByTestId("token")).toHaveLength(24);
    expect(document.querySelectorAll("image")).toHaveLength(0);
    unmount();

    shared.webgl = true;
    render(<Board teams={makeTeams()} />);
    expect(screen.getByTestId("character-coin-layer")).not.toBeNull();
    expect(screen.getByTestId("mock-coin-canvas")).toHaveAttribute("data-actor-count", "24");
  });

  it("marks the 3D layer with the active authoritative movement phase, token and steps", () => {
    const sequence = makeSequence();
    const { rerender } = render(
      <Board teams={makeTeams()} coinMovement={{ sequence, phase: "MOVING" }} />,
    );
    const layer = screen.getByTestId("character-coin-layer");
    expect(layer).toHaveAttribute("data-phase", "MOVING");
    expect(layer).toHaveAttribute("data-animating", "true");
    expect(layer).toHaveAttribute("data-animated-token-id", "team_1:token:0");
    expect(layer).toHaveAttribute("data-animated-steps", "2");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    const canvas = screen.getByTestId("mock-coin-canvas");
    expect(canvas).toHaveAttribute("data-phase", "MOVING");
    expect(canvas).toHaveAttribute("data-sequence-id", "7");
    expect(canvas).toHaveAttribute("data-sequence-token-id", "team_1:token:0");
    expect(canvas).toHaveAttribute("data-sequence-steps", "2");

    rerender(<Board teams={makeTeams()} coinMovement={{ sequence, phase: "IDLE" }} />);
    expect(screen.getByTestId("character-coin-layer")).toHaveAttribute("data-animating", "false");
    expect(screen.getByTestId("character-coin-layer")).not.toHaveAttribute("data-animated-token-id");
    expect(screen.getByTestId("mock-coin-canvas")).toHaveAttribute("data-sequence-id", "");

    rerender(
      <Board
        teams={makeTeams()}
        coinMovement={{ sequence: makeSequence({ animate: false }), phase: "MOVING" }}
      />,
    );
    expect(screen.getByTestId("character-coin-layer")).toHaveAttribute("data-animating", "false");
    expect(screen.getByTestId("character-coin-layer")).not.toHaveAttribute("data-animated-steps");

    rerender(<Board teams={makeTeams()} coinMovement={{ sequence: null, phase: "IDLE" }} />);
    expect(screen.getByTestId("character-coin-layer")).toHaveAttribute("data-phase", "IDLE");
    expect(screen.getByTestId("character-coin-layer")).toHaveAttribute("data-animating", "false");
  });
});
