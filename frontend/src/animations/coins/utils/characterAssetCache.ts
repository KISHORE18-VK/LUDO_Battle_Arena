/* Shared GLB cache for character miniatures.
 *
 * - One fetch + parse per character URL for the lifetime of the board overlay.
 * - Neighbouring tokens share the already-parsed scene (cloned object graph,
 *   shared geometries/materials/textures - no per-render or per-token reparse).
 * - Loads are queued with a small concurrency limit so a full board of 24 GLBs
 *   does not saturate the network or stall the main thread parsing them all in
 *   the same frame; tokens appear progressively instead.
 * - Failed loads are evicted so a retry is possible.
 * - Disposal happens explicitly when the overlay unmounts; anything resolving
 *   after disposal is disposed immediately instead of leaking. */

import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BufferGeometry, Material, Mesh, Texture } from "three";

interface CacheEntry {
  promise: Promise<GLTF>;
  gltf: GLTF | null;
}

interface PendingLoad {
  readonly url: string;
  readonly entry: CacheEntry;
  readonly epoch: number;
  readonly resolve: (gltf: GLTF) => void;
  readonly reject: (error: unknown) => void;
}

/** At most this many GLB fetches/parses run at once. */
const MAX_CONCURRENT_LOADS = 3;

const cache = new Map<string, CacheEntry>();
const pending: PendingLoad[] = [];
let activeLoads = 0;
let pumpScheduled = false;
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

function startLoad(job: PendingLoad): void {
  activeLoads += 1;
  const loader = new GLTFLoader();
  let request: Promise<GLTF>;
  try {
    request = loader.loadAsync(job.url);
  } catch (error) {
    request = Promise.reject(error);
  }
  request.then(
    (gltf) => {
      activeLoads -= 1;
      if (job.epoch !== cacheEpoch) {
        // The overlay that requested this model is gone; free it immediately.
        disposeGltf(gltf);
        job.reject(new Error("Character model cache was disposed during load"));
      } else {
        job.entry.gltf = gltf;
        job.resolve(gltf);
      }
      schedulePump();
    },
    (error) => {
      activeLoads -= 1;
      if (cache.get(job.url) === job.entry) cache.delete(job.url);
      job.reject(error);
      schedulePump();
    },
  );
}

function pump(): void {
  while (activeLoads < MAX_CONCURRENT_LOADS && pending.length > 0) {
    const job = pending.shift();
    if (!job) break;
    if (job.epoch !== cacheEpoch || cache.get(job.url) !== job.entry) {
      job.reject(new Error("Character model cache was disposed during load"));
      continue;
    }
    startLoad(job);
  }
}

function schedulePump(): void {
  if (pumpScheduled) return;
  pumpScheduled = true;
  // Let the current render/paint finish before kicking off parsing work.
  if (typeof setTimeout === "function") {
    setTimeout(() => {
      pumpScheduled = false;
      pump();
    }, 0);
  } else {
    Promise.resolve().then(() => {
      pumpScheduled = false;
      pump();
    });
  }
}

/** Load (or reuse) the parsed GLB for a public character asset URL. */
export function loadCharacterModel(url: string): Promise<GLTF> {
  const existing = cache.get(url);
  if (existing) return existing.promise;

  const epoch = cacheEpoch;
  let resolveJob!: (gltf: GLTF) => void;
  let rejectJob!: (error: unknown) => void;
  const promise = new Promise<GLTF>((resolve, reject) => {
    resolveJob = resolve;
    rejectJob = reject;
  });
  const entry: CacheEntry = { gltf: null, promise };
  cache.set(url, entry);
  pending.push({
    url,
    entry,
    epoch,
    resolve: resolveJob,
    reject: rejectJob,
  });
  schedulePump();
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
  const queued = pending.splice(0, pending.length);
  for (const job of queued) {
    job.reject(new Error("Character model cache was disposed during load"));
  }
  for (const entry of cache.values()) {
    if (entry.gltf) disposeGltf(entry.gltf);
  }
  cache.clear();
}
