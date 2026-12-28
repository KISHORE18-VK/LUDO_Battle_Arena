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

export type MiniatureBumpTextures = Partial<Record<MiniatureBumpKind, Texture>>;

function applyCommon(material: MeshStandardMaterial | MeshPhysicalMaterial, spec: MiniatureMaterialSpec): void {
  material.name = spec.color;
  // Every merged geometry group carries vertex colours from the builder.
  material.vertexColors = true;
  material.envMapIntensity = spec.envMapIntensity ?? 0.9;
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
): Material {
  const base = {
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0,
    bumpScale: spec.bumpScale ?? 0.3,
  };
  if (spec.clearcoat !== undefined) {
    const material = new MeshPhysicalMaterial({
      ...base,
      clearcoat: spec.clearcoat,
      clearcoatRoughness: spec.clearcoatRoughness ?? 0.2,
    });
    if (spec.bump && textures[spec.bump]) material.bumpMap = textures[spec.bump] ?? null;
    applyCommon(material as MeshStandardMaterial, spec);
    return material;
  }
  const material = new MeshStandardMaterial(base);
  if (spec.bump && textures[spec.bump]) material.bumpMap = textures[spec.bump] ?? null;
  applyCommon(material, spec);
  return material;
}

export function createHouseMiniatureMaterials(
  config: HouseMiniatureConfig,
  textures: MiniatureBumpTextures,
  biomeMaps: Readonly<Partial<Record<string, Texture>>> = {},
): Record<string, Material> {
  const materials: Record<string, Material> = {};
  for (const [key, spec] of Object.entries(config.materials)) {
    const material = createMiniatureMaterial(spec, textures) as MeshStandardMaterial;
    if (spec.biomeSurface) {
      const map = biomeMaps[key];
      if (map) {
        material.map = map;
        // The biome map already carries the final terrain colours; keep the
        // material base white so it does not darken the painted ground.
        material.color.set("#ffffff");
        // Discard the coin cut-outs painted into the biome map alpha channel
        // while keeping the terrain in the opaque render pass.
        material.alphaTest = 0.35;
        material.needsUpdate = true;
      }
    }
    materials[key] = material;
  }
  return materials;
}
