import type { HouseId } from "@/types";
import type { BoardPolygon } from "@/features/game/board/boardGeometry";

/** Which built-in procedural miniature represents a house. */
export type MiniatureModelId =
  | "drakonis"
  | "valkyrie"
  | "eldergrove"
  | "arcanum"
  | "northwolf"
  | "ironclad";

export type MiniatureBumpKind = "stone" | "fine" | "wood" | "ice";

/** Reusable PBR material recipe (converted to a Three material at runtime). */
export interface MiniatureMaterialSpec {
  readonly color: string;
  readonly roughness: number;
  readonly metalness?: number;
  readonly emissive?: string;
  readonly emissiveIntensity?: number;
  readonly opacity?: number;
  readonly transparent?: boolean;
  readonly flatShading?: boolean;
  readonly vertexColors?: boolean;
  readonly bump?: MiniatureBumpKind;
  readonly bumpScale?: number;
  readonly envMapIntensity?: number;
  readonly doubleSided?: boolean;
  readonly depthWrite?: boolean;
  readonly clearcoat?: number;
  readonly clearcoatRoughness?: number;
  /**
   * True for the full-polygon terrain surface: at runtime it receives the
   * house biome map/alpha mask so its themed ground is painted across the
   * whole wedge and cut clear around the four coin anchors.
   */
  readonly biomeSurface?: boolean;
}

export interface HouseMiniatureConfig {
  readonly houseId: HouseId;
  readonly model: MiniatureModelId;
  /** Display name of this fantasy world (documentation + tests). */
  readonly worldName: string;
  /** Short architectural description of the centrepiece. */
  readonly centrepiece: string;
  /** Additional yaw applied after facing the shared camera (radians). */
  readonly yawOffset?: number;
  /** Multiplier on the validated maximum footprint. */
  readonly footprintScale?: number;
  readonly depthScale?: number;
  /** Multiplier on the validated safe height budget. */
  readonly heightScale?: number;
  readonly materials: Readonly<Record<string, MiniatureMaterialSpec>>;
}

/** World-space dimensions handed to a miniature builder. */
export interface MiniatureDimensions {
  /** Full width of the validated footprint along local X. */
  readonly width: number;
  /** Full depth of the validated footprint along local Z. */
  readonly depth: number;
  /** Total silhouette height of the model along +Y. */
  readonly height: number;
  /** One board pixel expressed in world units (for small fixed offsets). */
  readonly unit: number;
}

/** Geometry groups produced by a miniature generator, keyed by material id. */
export interface MiniaturePart {
  readonly key: string;
  readonly geometry: import("three").BufferGeometry;
}

/** A point in the miniature group's local X/Z ground plane (world units). */
export interface MiniatureLocalPoint {
  readonly x: number;
  readonly z: number;
}

/** One house coin anchor expressed in the miniature group's local space. */
export interface MiniatureLocalCoin extends MiniatureLocalPoint {
  readonly radius: number;
  readonly boardX: number;
  readonly boardY: number;
}

/**
 * Per-house biome context: the real house wedge mapped into the miniature's
 * local ground plane, the four coin obstacles and exact screen projection
 * helpers. Used to fill the entire house polygon around the centrepiece.
 */
export interface HouseBiomeLayout {
  /** The real house polygon in board SVG pixels (used for screen checks). */
  readonly boardPolygon: BoardPolygon;
  /** The real house polygon in local X/Z units (full footprint). */
  readonly polygon: readonly MiniatureLocalPoint[];
  /** Slightly inset polygon used for the opaque themed ground mesh. */
  readonly groundPolygon: readonly MiniatureLocalPoint[];
  /** Coin obstacles in local ground space with conservative world radii. */
  readonly coins: readonly MiniatureLocalCoin[];
  /** Marker radius of a coin in board SVG pixels. */
  readonly coinScreenRadius: number;
  /** World units per board pixel at the house centre. */
  readonly unit: number;
  /** Project a local point to board SVG pixel coordinates. */
  readonly projectLocal: (x: number, y: number, z: number) => { x: number; y: number };
  /** Map a board SVG pixel position onto the local ground plane. */
  readonly boardToLocal: (bx: number, by: number) => MiniatureLocalPoint;
}
