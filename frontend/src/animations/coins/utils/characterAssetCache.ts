/* Shared GLB cache for character miniatures.
 *
 * - One fetch + parse per character URL for the lifetime of the board overlay.
 * - Neighbouring tokens share the already-parsed scene (cloned object graph,
 *   shared geometries/materials/textures - no per-render or per-token reparse).
 * - Failed loads are evicted so a retry is possible.
 * - Disposal happens explicitly when the overlay unmounts; anything resolving
 *   after disposal is disposed immediately instead of leaking. */

import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BufferGeometry, Material, Mesh, Texture } from "three";

interface CacheEntry {
  readonly promise: Promise<GLTF>;
  gltf: GLTF | null;
}

const cache = new Map<string, CacheEntry>();
let cacheEpoch = 0;

function disposeGltf(gltf: GLTF): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();

  gltf.scene.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry) geometries.add(mesh.geometry);
      const material = mesh.material;
      if (Array.isArray(material)) {
        for (const entry of material) materials.add(entry);
      } else if (material) {
        materials.add(material);
      }
    }
  });

  const textures = new Set<Texture>();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      const maybeTexture = value as Texture | null;
      if (maybeTexture && typeof maybeTexture === "object" && maybeTexture.isTexture) {
        textures.add(maybeTexture);
      }
    }
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
}

/** Load (or reuse) the parsed GLB for a public character asset URL. */
export function loadCharacterModel(url: string): Promise<GLTF> {
  const existing = cache.get(url);
  if (existing) return existing.promise;

  const epoch = cacheEpoch;
  const loader = new GLTFLoader();
  const entry: CacheEntry = {
    gltf: null,
    promise: Promise.resolve(null as unknown as GLTF),
  };
  const promise = loader.loadAsync(url).then(
    (gltf) => {
      if (epoch !== cacheEpoch) {
        // The overlay that requested this model is gone; free it immediately.
        disposeGltf(gltf);
        throw new Error("Character model cache was disposed during load");
      }
      entry.gltf = gltf;
      return gltf;
    },
    (error) => {
      if (cache.get(url) === entry) cache.delete(url);
      throw error;
    },
  );
  // The loader promise settles asynchronously, so the entry is cached before
  // any continuation can observe it.
  (entry as { promise: Promise<GLTF> }).promise = promise;
  cache.set(url, entry);
  return promise;
}

export function hasCachedCharacterModel(url: string): boolean {
  return Boolean(cache.get(url)?.gltf);
}

/** Number of unique character models currently held in memory. */
export function cachedCharacterModelCount(): number {
  return cache.size;
}

/** Dispose every cached character GLB and clear the cache. */
export function disposeCharacterModelCache(): void {
  cacheEpoch += 1;
  for (const entry of cache.values()) {
    if (entry.gltf) disposeGltf(entry.gltf);
  }
  cache.clear();
}
