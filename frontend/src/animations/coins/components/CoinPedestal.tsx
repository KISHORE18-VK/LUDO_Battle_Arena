/* Premium bevelled pedestal shared by every 3D token.
 *
 * The characters are authored as normalized GLBs with their own small base;
 * this plinth wraps that base with a smooth lathed bevel and a thin metallic
 * trim ring in the player colour/brass palette. Geometry is created once per
 * scene and materials are cached per player colour, so 24 tokens add only two
 * tiny draw calls each and never re-parse or re-tessellate. The top of the
 * plinth is the resting plane for the character GLB (no floating, the base
 * always sits on the ground contact shadow). */

import { useMemo } from "react";
import {
  LatheGeometry,
  MeshStandardMaterial,
  TorusGeometry,
  Vector2,
} from "three";
import { COIN_LAYOUT } from "../constants/coinAnimationConfig";
import type { CoinQualitySettings } from "../quality/coinQuality";

export interface PedestalAssetSet {
  readonly geometry: LatheGeometry;
  readonly trimGeometry: TorusGeometry;
}

export interface PedestalMaterials {
  readonly plinth: MeshStandardMaterial;
  readonly trim: MeshStandardMaterial;
}

/** Shared smooth-beveled disc profile (radius, height) for the plinth. */
export function createPedestalGeometry(): LatheGeometry {
  const r = COIN_LAYOUT.pedestalRadius;
  const h = COIN_LAYOUT.pedestalHeight;
  const profile = [
    new Vector2(0, 0),
    new Vector2(r * 0.86, 0),
    new Vector2(r * 0.97, h * 0.1),
    new Vector2(r, h * 0.28),
    new Vector2(r, h * 0.55),
    new Vector2(r * 0.985, h * 0.72),
    new Vector2(r * 0.94, h * 0.86),
    new Vector2(r * 0.87, h * 0.96),
    new Vector2(r * 0.78, h),
    new Vector2(0, h),
  ];
  const geometry = new LatheGeometry(profile, 40);
  geometry.computeVertexNormals();
  return geometry;
}

export function createPedestalTrimGeometry(): TorusGeometry {
  const r = COIN_LAYOUT.pedestalRadius;
  const h = COIN_LAYOUT.pedestalHeight;
  // A slim raised band wrapping the plinth shoulder.
  return new TorusGeometry(r * 0.985, h * 0.14, 10, 48).rotateX(Math.PI / 2).translate(
    0,
    h * 0.58,
    0,
  );
}

export function createPedestalMaterials(
  colourHex: string,
  quality: CoinQualitySettings,
): PedestalMaterials {
  const detailed = quality.pedestalDetail;
  const plinth = new MeshStandardMaterial({
    color: colourHex,
    roughness: detailed ? 0.34 : 0.72,
    metalness: detailed ? 0.42 : 0.08,
    envMapIntensity: detailed ? 0.9 : 0.3,
    emissive: colourHex,
    emissiveIntensity: detailed ? 0.055 : 0,
  });
  const trim = new MeshStandardMaterial({
    color: detailed ? "#ecd08c" : "#c9b27a",
    roughness: detailed ? 0.28 : 0.6,
    metalness: detailed ? 0.72 : 0.15,
    envMapIntensity: detailed ? 1 : 0.3,
  });
  plinth.name = `token-plinth-${colourHex}`;
  trim.name = `token-trim-${colourHex}`;
  return { plinth, trim };
}

export interface CoinPedestalProps {
  assets: PedestalAssetSet;
  materials: PedestalMaterials;
  castShadow: boolean;
}

export default function CoinPedestal({
  assets,
  materials,
  castShadow,
}: CoinPedestalProps) {
  const meshes = useMemo(
    () => (
      <>
        <mesh
          name="token-pedestal-base"
          geometry={assets.geometry}
          material={materials.plinth}
          castShadow={castShadow}
          receiveShadow={false}
        />
        <mesh
          name="token-pedestal-trim"
          geometry={assets.trimGeometry}
          material={materials.trim}
          castShadow={castShadow}
          receiveShadow={false}
        />
      </>
    ),
    [assets.geometry, assets.trimGeometry, castShadow, materials.plinth, materials.trim],
  );
  return meshes;
}
