/* ELDERGROVE biome population — Sylvanheart's living woodland.
 * Mushroom cottages, extra layered trees, berry bushes, wildflowers, mossy
 * boulders and glowing spirit lanterns fill the forest floor around the
 * ancient tree-cathedral. */

import type { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { createBiomeKit, type BiomeGenerator } from "./shared";

function mushroomHouse(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  const stemH = h * 0.5;
  // Creamy stem house with a little wooden door and glowing windows.
  b.cyl("mushroomStem", r * 0.5, r * 0.62, stemH, 8, x, 0, z);
  b.cyl("moss", r * 0.66, r * 0.74, h * 0.08, 8, x, 0, z);
  b.box("wood", r * 0.32, stemH * 0.56, r * 0.12, x, 0, z + r * 0.52);
  b.sphere("lantern", r * 0.12, x - r * 0.34, stemH * 0.62, z + r * 0.4, { segments: 6 });
  b.sphere("lantern", r * 0.1, x + r * 0.42, stemH * 0.56, z + r * 0.28, { segments: 6 });
  // Big spotted mushroom cap as the roof.
  const capR = r * 1.0;
  b.sphere("mushroomCap", capR, x, stemH + h * 0.12, z, { sy: 0.56, segments: 10 });
  b.torus("mushroomStem", capR * 0.74, capR * 0.12, x, stemH + h * 0.04, z, {
    rx: Math.PI / 2,
    radialSegments: 6,
    tubularSegments: 14,
  });
  // Cream spots dotted across the cap.
  const spots: Array<readonly [number, number]> = [
    [0, 0.12],
    [0.52, -0.1],
    [-0.5, -0.14],
    [0.12, 0.52],
    [0.3, -0.5],
    [-0.34, 0.42],
  ];
  spots.forEach(([sx, sz], index) => {
    const angle = Math.atan2(sz, sx);
    const spread = Math.hypot(sx, sz) * capR;
    const dome = Math.sqrt(Math.max(0.05, 1 - Math.hypot(sx * 0.8, sz) ** 2));
    b.sphere(
      "mushroomSpot",
      capR * (index === 0 ? 0.2 : 0.14),
      x + Math.cos(angle) * spread,
      stemH + h * 0.12 + dome * capR * 0.5,
      z + Math.sin(angle) * spread * 0.85,
      { sy: 0.42, segments: 6 },
    );
  });
  b.sphere("lantern", capR * 0.12, x, stemH + h * 0.12 + capR * 0.6, z, { segments: 6 });
}

function groveTree(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("bark", r * 0.2, r * 0.34, h * 0.52, 7, x, 0, z);
  // Roots.
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + 0.4;
    b.ico("barkLight", r * 0.24, x + Math.cos(angle) * r * 0.34, r * 0.12, z + Math.sin(angle) * r * 0.3, {
      sy: 0.6,
    });
  }
  // Layered canopy.
  b.ico("leafDark", r * 0.82, x, h * 0.62, z, { sx: 1.08, sy: 0.82, sz: 1.04 });
  b.ico("leafMid", r * 0.62, x - r * 0.34, h * 0.7, z + r * 0.22, { sx: 1.0, sy: 0.86, sz: 1.0 });
  b.ico("leafBright", r * 0.5, x + r * 0.38, h * 0.66, z + r * 0.26, { sx: 1.05, sy: 0.8, sz: 0.95 });
  b.ico("leafMid", r * 0.44, x + r * 0.06, h * 0.86, z - r * 0.16, { sx: 1.0, sy: 0.84, sz: 1.0 });
  b.ico("leafGold", r * 0.26, x + r * 0.22, h * 0.94, z + r * 0.18, { sy: 0.8 });
  // Hanging lantern pods.
  b.cyl("bark", r * 0.04, r * 0.04, h * 0.14, 4, x - r * 0.55, h * 0.52, z + r * 0.4);
  b.sphere("lantern", r * 0.11, x - r * 0.55, h * 0.52, z + r * 0.4, { segments: 6 });
  b.sphere("glowCyan", r * 0.09, x + r * 0.58, h * 0.5, z + r * 0.22, { segments: 6 });
}

function berryBush(b: MiniBuilder, x: number, z: number, r: number): void {
  b.ico("leafMid", r * 0.66, x, r * 0.38, z, { sx: 1.18, sy: 0.8, sz: 1.1 });
  b.ico("leafDark", r * 0.6, x + r * 0.34, r * 0.32, z + r * 0.24, { sx: 1.1, sy: 0.78, sz: 1.0 });
  b.ico("leafBright", r * 0.48, x - r * 0.42, r * 0.4, z + r * 0.2, { sx: 1.05, sy: 0.8, sz: 1.0 });
  b.ico("moss", r * 0.34, x + r * 0.08, r * 0.26, z - r * 0.5, { sy: 0.7 });
  b.sphere("blossom", r * 0.12, x - r * 0.18, r * 0.72, z + r * 0.42, { segments: 6 });
  b.sphere("blossom", r * 0.1, x + r * 0.42, r * 0.64, z + r * 0.32, { segments: 6 });
  b.sphere("blossom", r * 0.09, x + r * 0.08, r * 0.8, z - r * 0.18, { segments: 6 });
}

function wildflowerClump(b: MiniBuilder, x: number, z: number, r: number): void {
  const petalKeys = ["blossom", "leafGold", "glowCyan", "lantern"] as const;
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2 + x * 9.3;
    const offset = r * (0.28 + (index % 2) * 0.34);
    const fx = x + Math.cos(angle) * offset;
    const fz = z + Math.sin(angle) * offset;
    const stem = r * (0.65 + (index % 3) * 0.16);
    b.cyl("leafMid", r * 0.045, r * 0.06, stem, 4, fx, 0, fz);
    b.sphere(petalKeys[index % petalKeys.length], r * 0.15, fx, stem + r * 0.08, fz, {
      segments: 5,
      sy: 0.7,
    });
  }
  b.ico("moss", r * 0.5, x, r * 0.1, z, { sx: 1.2, sy: 0.3, sz: 1.0 });
}

function mossyStone(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("stone", r * 0.56, x, h * 0.3, z, { sx: 1.15, sy: 0.8, sz: 1.0, ry: 0.6 });
  b.ico("moss", r * 0.48, x - r * 0.18, h * 0.52, z + r * 0.08, { sx: 1.1, sy: 0.42, sz: 1.0 });
  b.ico("leafBright", r * 0.22, x + r * 0.36, h * 0.3, z + r * 0.24, { sy: 0.8 });
  b.sphere("glowCyan", r * 0.07, x - r * 0.2, h * 0.74, z + r * 0.2, { segments: 5 });
}

function spiritLantern(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("wood", r * 0.15, r * 0.24, h * 0.68, 6, x, 0, z);
  b.box("wood", r * 0.9, r * 0.12, r * 0.14, x + r * 0.28, h * 0.66, z);
  b.cyl("wood", r * 0.05, r * 0.05, h * 0.16, 4, x + r * 0.64, h * 0.5, z);
  b.sphere("lantern", r * 0.24, x + r * 0.64, h * 0.52, z, { segments: 6 });
  b.ico("moss", r * 0.3, x, r * 0.12, z, { sx: 1.2, sy: 0.4, sz: 1.0 });
}

export const populateEldergroveBiome: BiomeGenerator = (b, dims, layout) => {
  const { planner } = createBiomeKit(b, dims, layout);

  // Mushroom cottages nestle around the great tree.
  for (const site of planner.findSites({
    radius: 0.03,
    height: 0.04,
    count: 3,
    step: 0.04,
    gap: 0.004,
    preferred: [
      { x: 0.05, z: 0.2 },
      { x: -0.13, z: 0.12 },
      { x: 0.155, z: 0.075 },
    ],
  })) {
    mushroomHouse(b, site.x, site.z, site.radius, 0.04);
  }

  // Extra trees of two heights fill the canopy edges.
  for (const site of planner.findSites({
    radius: 0.024,
    height: 0.074,
    count: 6,
    step: 0.034,
    gap: 0.0035,
  })) {
    groveTree(b, site.x, site.z, site.radius, 0.074);
  }
  for (const site of planner.findSites({
    radius: 0.016,
    height: 0.048,
    count: 7,
    step: 0.028,
    gap: 0.003,
  })) {
    groveTree(b, site.x, site.z, site.radius, 0.048);
  }

  // Mossy stones, berry bushes, flowers and firefly lanterns.
  for (const site of planner.findSites({
    radius: 0.015,
    height: 0.024,
    count: 6,
    step: 0.028,
    gap: 0.0025,
  })) {
    mossyStone(b, site.x, site.z, site.radius, 0.024);
  }
  for (const site of planner.findSites({
    radius: 0.013,
    height: 0.016,
    count: 10,
    step: 0.024,
    gap: 0.002,
  })) {
    berryBush(b, site.x, site.z, site.radius);
  }
  for (const site of planner.findSites({
    radius: 0.011,
    height: 0.02,
    count: 10,
    step: 0.022,
    gap: 0.002,
  })) {
    wildflowerClump(b, site.x, site.z, site.radius);
  }
  for (const site of planner.findSites({
    radius: 0.008,
    height: 0.032,
    count: 5,
    step: 0.024,
    gap: 0.002,
  })) {
    spiritLantern(b, site.x, site.z, site.radius, 0.032);
  }
};
