/* Renders one character GLB inside the board's 3D coin overlay.
 *
 * The asset loader caches the parsed GLB per URL; each token instantiates a
 * lightweight clone of the object graph that shares the cached geometries,
 * materials and textures (no per-render or per-token reparse). Shadows are
 * enabled on the meshes; the layer owns disposal of the shared cache. */

import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import type { Group, Mesh } from "three";
import { loadCharacterModel } from "../utils/characterAssetCache";

export interface CharacterModelProps {
  /** Public GLB path from the character registry. */
  url: string;
  /**
   * Whether the character's ~19 material primitives enter the shadow pass.
   * The grounded contact-shadow decal and pedestal keep tokens anchored even
   * when disabled, so medium tier can skip the expensive extra draw pass.
   */
  castShadow?: boolean;
}

export default function CharacterModel({ url, castShadow = true }: CharacterModelProps) {
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const [scene, setScene] = useState<Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    setScene(null);
    loadCharacterModel(url).then(
      (gltf) => {
        if (cancelled) return;
        // Clone the scene graph only; geometries/materials/textures stay
        // shared with the cached GLB.
        const instance = gltf.scene.clone(true);
        instance.traverse((object) => {
          const mesh = object as Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = castShadow;
            mesh.receiveShadow = false;
          }
        });
        setScene(instance);
        // The cached shadow map needs one refresh to include this new caster.
        if (castShadow && gl.shadowMap.enabled) gl.shadowMap.needsUpdate = true;
        invalidate();
      },
      () => {
        if (!cancelled) setScene(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [castShadow, gl, invalidate, url]);

  if (!scene) return null;
  return <primitive object={scene} />;
}
