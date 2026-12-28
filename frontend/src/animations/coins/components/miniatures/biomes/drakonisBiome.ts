/* DRAKONIS biome population — Emberpeak's volcanic slopes.
 * A glowing lava moat encircles the citadel (painted into the terrain map),
 * crossed by a basalt arch bridge; basalt boulders, obsidian spires, charred
 * pines, broken watchtowers and ember braziers fill every remaining pocket. */

import { crystalShard, type MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { createBiomeKit, type BiomeGenerator } from "./shared";

function basaltRock(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  const main = Math.min(r * 0.55, h * 0.55);
  b.dodeca("stoneDark", main, x, h * 0.34, z, {
    sx: 1.24,
    sy: 0.86,
    sz: 1.08,
    ry: b.range(0, Math.PI),
  });
  b.ico("stone", main * 0.66, x + r * 0.34, main * 0.5, z + r * 0.16, { sy: 0.85 });
  b.ico("stoneDark", main * 0.56, x - r * 0.3, main * 0.42, z - r * 0.16, { sy: 0.8 });
  b.octa("glowEmber", main * 0.16, x + r * 0.1, h * 0.55, z + r * 0.1, { sy: 1.7 });
  b.octa("glowEmber", main * 0.12, x - r * 0.24, h * 0.36, z - r * 0.12, { sy: 1.6 });
}

function obsidianSpire(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  crystalShard(b, "stoneDark", "glowEmber", x - r * 0.3, 0, z - r * 0.1, r * 0.3, h * 0.72, 0.06, -0.1, 5);
  crystalShard(b, "stoneDark", "glowHot", x + r * 0.25, 0, z + r * 0.12, r * 0.34, h * 0.92, -0.05, 0.08, 5);
  crystalShard(b, "stoneDark", "glowEmber", x + r * 0.04, 0, z - r * 0.32, r * 0.24, h * 0.6, 0.1, 0.04, 5);
  b.dodeca("stone", r * 0.28, x, r * 0.16, z, { sy: 0.55 });
  b.octa("glowEmber", r * 0.12, x - r * 0.5, r * 0.22, z + r * 0.34, { sy: 1.4 });
}

function charredPine(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("stoneDark", r * 0.11, r * 0.17, h * 0.42, 6, x, 0, z);
  b.cone("roofDark", r * 0.56, h * 0.3, 7, x, h * 0.28, z);
  b.cone("roof", r * 0.44, h * 0.28, 7, x, h * 0.48, z);
  b.cone("roofDark", r * 0.31, h * 0.26, 7, x, h * 0.68, z);
  b.octa("glowEmber", r * 0.11, x, h * 0.95, z, { sy: 2.1 });
  // Glowing embers nestled in the scorched branches.
  b.octa("glowHot", r * 0.07, x + r * 0.32, h * 0.54, z + r * 0.12, { sy: 1.6 });
  b.octa("glowEmber", r * 0.065, x - r * 0.28, h * 0.72, z - r * 0.12, { sy: 1.5 });
  b.ico("stone", r * 0.2, x - r * 0.5, r * 0.16, z + r * 0.2, { sy: 0.7 });
  b.ico("stoneDark", r * 0.17, x + r * 0.46, r * 0.14, z - r * 0.2, { sy: 0.65 });
}

function watchTower(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("stone", r * 0.6, r * 0.7, h * 0.2, 8, x, 0, z);
  b.cyl("stoneDark", r * 0.48, r * 0.58, h * 0.44, 8, x, h * 0.2, z);
  b.cyl("stoneLight", r * 0.54, r * 0.5, h * 0.07, 8, x, h * 0.6, z);
  // Battlements, some broken away.
  for (let index = 0; index < 6; index += 1) {
    if (index === 2) continue;
    const angle = (index / 6) * Math.PI * 2 + 0.2;
    b.box(
      "stone",
      r * 0.2,
      h * 0.1,
      r * 0.18,
      x + Math.cos(angle) * r * 0.44,
      h * 0.67,
      z + Math.sin(angle) * r * 0.44,
      { ry: -angle },
    );
  }
  // Signal brazier on top.
  b.cyl("bronze", r * 0.22, r * 0.14, h * 0.09, 6, x, h * 0.67, z);
  b.octa("glowHot", r * 0.2, x, h * 0.86, z, { sy: 1.7 });
  b.octa("glowEmber", r * 0.12, x, h * 0.94, z, { sy: 1.6 });
  // Fallen masonry blocks around the base.
  b.box("stoneDark", r * 0.3, h * 0.1, r * 0.22, x + r * 0.58, 0, z + r * 0.18, { ry: 0.5 });
  b.box("stone", r * 0.24, h * 0.09, r * 0.2, x - r * 0.55, 0, z + r * 0.24, { ry: -0.4 });
}

function brazier(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("stoneDark", r * 0.7, r * 0.8, h * 0.14, 6, x, 0, z);
  b.cyl("bronze", r * 0.24, r * 0.32, h * 0.32, 6, x, h * 0.14, z);
  b.cyl("bronze", r * 0.52, r * 0.28, h * 0.16, 8, x, h * 0.46, z);
  b.octa("glowEmber", r * 0.34, x, h * 0.76, z, { sy: 1.5 });
  b.octa("glowHot", r * 0.22, x, h * 0.88, z, { sy: 1.8 });
  b.box("bronze", r * 0.86, h * 0.06, r * 0.1, x, h * 0.46, z, { ry: 0.4 });
}

function emberCrystals(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("stoneDark", r * 0.52, x, r * 0.24, z, { sy: 0.42 });
  b.octa("glowEmber", r * 0.3, x - r * 0.14, h * 0.52, z, { sy: 1.9 });
  b.octa("glowHot", r * 0.22, x + r * 0.28, h * 0.42, z + r * 0.1, { sy: 1.7 });
  b.octa("glowEmber", r * 0.16, x + r * 0.04, h * 0.36, z - r * 0.26, { sy: 1.6 });
}

function magmaBridge(
  b: MiniBuilder,
  x: number,
  z: number,
  halfLength: number,
  width: number,
  h: number,
): void {
  const segments = 9;
  const segmentLength = (halfLength * 2) / segments;
  for (let index = 0; index < segments; index += 1) {
    const t = index / (segments - 1);
    const zz = z + (t - 0.5) * halfLength * 2;
    const arch = Math.sin(t * Math.PI) * h * 0.46;
    b.boxCenter("stoneLight", width, h * 0.11, segmentLength * 1.08, x, h * 0.2 + arch, zz);
    b.boxCenter("stone", width * 0.16, h * 0.15, segmentLength, x - width * 0.48, h * 0.29 + arch, zz);
    b.boxCenter("stone", width * 0.16, h * 0.15, segmentLength, x + width * 0.48, h * 0.29 + arch, zz);
    if (index % 2 === 0) {
      b.boxCenter("bronze", width * 0.2, h * 0.06, width * 0.14, x - width * 0.48, h * 0.37 + arch, zz);
      b.boxCenter("bronze", width * 0.2, h * 0.06, width * 0.14, x + width * 0.48, h * 0.37 + arch, zz);
    }
  }
  // Gate posts with ember lanterns at both ends.
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      const px = x + side * width * 0.5;
      const pz = z + end * (halfLength - segmentLength * 0.3);
      b.cyl("stoneDark", h * 0.11, h * 0.16, h * 0.72, 6, px, 0, pz);
      b.box("bronze", h * 0.34, h * 0.08, h * 0.34, px, h * 0.72, pz);
      b.octa("glowHot", h * 0.15, px, h * 0.9, pz, { sy: 1.6 });
    }
  }
}

export const populateDrakonisBiome: BiomeGenerator = (b, dims, layout) => {
  const { planner } = createBiomeKit(b, dims, layout);

  // Basalt arch bridge spanning the lava moat in front of the gatehouse.
  const bridgeX = 0;
  const bridgeZ = 0.212;
  const bridgeRadius = 0.043;
  const bridgeSites = planner.findSites({
    radius: bridgeRadius,
    height: 0.05,
    count: 1,
    step: 0.04,
    gap: 0.005,
    preferred: [
      { x: bridgeX, z: bridgeZ },
      { x: 0.008, z: 0.205 },
      { x: -0.008, z: 0.205 },
    ],
  });
  for (const site of bridgeSites) {
    magmaBridge(b, site.x, site.z + 0.002, 0.038, 0.032, 0.05);
  }

  // Broken watchtowers and obsidian spires as landmark props.
  for (const site of planner.findSites({
    radius: 0.032,
    height: 0.075,
    count: 2,
    step: 0.045,
    gap: 0.005,
  })) {
    watchTower(b, site.x, site.z, site.radius, 0.075);
  }
  for (const site of planner.findSites({
    radius: 0.024,
    height: 0.06,
    count: 5,
    step: 0.036,
    gap: 0.004,
  })) {
    obsidianSpire(b, site.x, site.z, site.radius, 0.06);
  }

  // Volcanic boulders, charred pines, braziers and ember crystals.
  for (const site of planner.findSites({
    radius: 0.03,
    height: 0.034,
    count: 7,
    step: 0.034,
    gap: 0.003,
  })) {
    basaltRock(b, site.x, site.z, site.radius, 0.034);
  }
  for (const site of planner.findSites({
    radius: 0.028,
    height: 0.066,
    count: 5,
    step: 0.036,
    gap: 0.004,
  })) {
    charredPine(b, site.x, site.z, site.radius, 0.066);
  }
  for (const site of planner.findSites({
    radius: 0.013,
    height: 0.032,
    count: 5,
    step: 0.03,
    gap: 0.0025,
  })) {
    brazier(b, site.x, site.z, site.radius, 0.032);
  }
  for (const site of planner.findSites({
    radius: 0.011,
    height: 0.02,
    count: 8,
    step: 0.026,
    gap: 0.002,
  })) {
    emberCrystals(b, site.x, site.z, site.radius, 0.02);
  }
};
