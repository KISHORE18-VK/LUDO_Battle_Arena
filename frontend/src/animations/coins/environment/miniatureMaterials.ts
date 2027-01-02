/* Converts pure material recipes into Three.js materials at runtime. */

import {
  DoubleSide,
  FrontSide,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Material,
  type Texture,
} from "three";
import type {
  HouseMiniatureConfig,
  MiniatureBumpKind,
  MiniatureMaterialSpec,
} from "./houseMiniatureTypes";
import type { CoinQualitySettings } from "../quality/coinQuality";

export type MiniatureBumpTextures = Partial<Record<MiniatureBumpKind, Texture>>;

function envIntensityForQuality(
  base: number,
  quality: CoinQualitySettings | undefined,
): number {
  if (!quality) return base;
  if (quality.tier === "low") return base * 0.35;
  if (quality.tier === "medium") return base * 0.85;
  return base * 1.05;
}

function applyCommon(
  material: MeshStandardMaterial | MeshPhysicalMaterial,
  spec: MiniatureMaterialSpec,
  quality: CoinQualitySettings | undefined,
): void {
  material.name = spec.color;
  // Every merged geometry group carries vertex colours from the builder.
  material.vertexColors = true;
  material.envMapIntensity = envIntensityForQuality(spec.envMapIntensity ?? 0.9, quality);
  material.side = spec.doubleSided ? DoubleSide : FrontSide;
  material.transparent = spec.transparent ?? (spec.opacity !== undefined && spec.opacity < 1);
  material.opacity = spec.opacity ?? 1;
  material.depthWrite = spec.depthWrite ?? !material.transparent;
  material.flatShading = spec.flatShading ?? false;
  if (spec.emissive) {
    material.emissive.set(spec.emissive);
    material.emissiveIntensity = spec.emissiveIntensity ?? 1;
  }
  material.needsUpdate = true;
}

export function createMiniatureMaterial(
  spec: MiniatureMaterialSpec,
  textures: MiniatureBumpTextures,
  quality?: CoinQualitySettings,
): Material {
  const useBump = !quality || quality.bumpMaps;
  const bumpScale =
    (spec.bumpScale ?? 0.3) * (quality?.tier === "high" ? 1.12 : 1);
  const base = {
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0,
    bumpScale,
  };
  if (spec.clearcoat !== undefined && (!quality || quality.clearcoat)) {
    const material = new MeshPhysicalMaterial({
      ...base,
      clearcoat: spec.clearcoat,
      clearcoatRoughness: spec.clearcoatRoughness ?? 0.2,
    });
    if (useBump && spec.bump && textures[spec.bump]) {
      material.bumpMap = textures[spec.bump] ?? null;
    }
    applyCommon(material as MeshStandardMaterial, spec, quality);
    return material;
  }
  const material = new MeshStandardMaterial(base);
  if (useBump && spec.bump && textures[spec.bump]) {
    material.bumpMap = textures[spec.bump] ?? null;
  }
  applyCommon(material, spec, quality);
  return material;
}

export function createHouseMiniatureMaterials(
  config: HouseMiniatureConfig,
  textures: MiniatureBumpTextures,
  biomeMaps: Readonly<Partial<Record<string, Texture>>> = {},
  quality?: CoinQualitySettings,
): Record<string, Material> {
  const materials: Record<string, Material> = {};
  for (const [key, spec] of Object.entries(config.materials)) {
    const material = createMiniatureMaterial(spec, textures, quality) as MeshStandardMaterial;
    if (spec.biomeSurface) {
      const map = biomeMaps[key];
      if (map) {
        material.map = map;
        // The biome map already carries the final terrain colours; keep the
        // material base white so it does not darken the painted ground.
        material.color.set("#ffffff");
        // The biome map is fully opaque across the wedge; keep an alpha test so
        // any antialiased texture edge is discarded in the opaque pass.
        material.alphaTest = 0.35;
        material.needsUpdate = true;
      }
    }
    materials[key] = material;
  }
  return materials;
}
