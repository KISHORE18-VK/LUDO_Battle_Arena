/* ARCANUM biome population — Astralis's arcane observatory floor.
 * Floating crystal clusters, rune monoliths, orrery pedestals, portal shrines,
 * arcane street lamps and obsidian shards crowd the gaps around the fortress. */

import { crystalShard, type MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { createBiomeKit, starShape, type BiomeGenerator } from "./shared";

function crystalCluster(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("obsidian", r * 0.56, x, r * 0.16, z, { sx: 1.15, sy: 0.42, sz: 1.0, ry: b.range(0, 1) });
  crystalShard(b, "crystal", "glowViolet", x - r * 0.28, r * 0.14, z, r * 0.24, h * 0.68, 0.08, -0.14, 5);
  crystalShard(b, "crystal", "glowCyan", x + r * 0.26, r * 0.14, z + r * 0.1, r * 0.28, h * 0.94, -0.06, 0.12, 5);
  crystalShard(b, "crystalDark", "glowMagenta", x + r * 0.02, r * 0.12, z - r * 0.32, r * 0.2, h * 0.6, 0.14, 0.04, 5);
  b.octa("glowMagenta", r * 0.12, x + r * 0.5, h * 0.36, z + r * 0.34, { sy: 1.7 });
  b.octa("glowViolet", r * 0.1, x - r * 0.5, h * 0.44, z + r * 0.2, { sy: 1.8 });
}

function runeMonolith(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.box("stoneDark", r * 1.2, h * 0.12, r * 0.86, x, 0, z);
  b.tetra("obsidian", r * 0.86, x, h * 0.44, z, { sx: 0.72, sy: h / (r * 1.45), sz: 0.48 });
  // Glowing rune bands carved into the front face.
  for (let index = 0; index < 4; index += 1) {
    const y = h * (0.26 + index * 0.17);
    const w = r * (index % 2 === 0 ? 0.52 : 0.34);
    b.box("glowViolet", w, h * 0.035, r * 0.08, x, y, z + r * 0.2);
    if (index < 3) {
      b.box("glowCyan", w, r * 0.06, r * 0.08, x - w * 0.44, y - h * 0.08, z + r * 0.2);
    }
  }
  b.octa("glowMagenta", r * 0.14, x, h * 1.02, z, { sy: 1.8 });
  b.box("stonePurple", r * 0.56, h * 0.08, r * 0.5, x - r * 0.7, 0, z + r * 0.24, { ry: 0.4 });
  b.box("stonePurple", r * 0.44, h * 0.07, r * 0.42, x + r * 0.68, 0, z + r * 0.2, { ry: -0.35 });
}

function orreryPedestal(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("stoneDark", r * 0.72, r * 0.86, h * 0.1, 8, x, 0, z);
  b.cyl("stonePurple", r * 0.36, r * 0.54, h * 0.2, 8, x, h * 0.1, z);
  b.cyl("trim", r * 0.24, r * 0.3, h * 0.36, 8, x, h * 0.3, z);
  // Armillary hoops and a central glowing astral core.
  b.torus("gold", r * 0.6, r * 0.055, x, h * 0.76, z, { rx: Math.PI / 2.4, ry: 0.5 });
  b.torus("gold", r * 0.48, r * 0.045, x, h * 0.78, z, { rx: Math.PI / 2, rz: Math.PI / 2.6 });
  b.torus("trim", r * 0.36, r * 0.04, x, h * 0.75, z, { ry: 0.8 });
  b.sphere("glowViolet", r * 0.24, x, h * 0.77, z, { segments: 8 });
  b.octa("glowCyan", r * 0.13, x, h * 0.98, z, { sy: 2.0 });
  b.sphere("glowMagenta", r * 0.09, x + r * 0.6, h * 0.76, z + r * 0.18, { segments: 5 });
  b.sphere("glowCyan", r * 0.08, x - r * 0.52, h * 0.82, z - r * 0.12, { segments: 5 });
}

function portalShrine(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.box("stoneDark", r * 1.3, h * 0.1, r * 0.8, x, 0, z);
  b.box("stonePurple", r * 0.28, h * 0.78, r * 0.34, x - r * 0.52, h * 0.08, z, { rz: 0.06 });
  b.box("stonePurple", r * 0.28, h * 0.78, r * 0.34, x + r * 0.52, h * 0.08, z, { rz: -0.06 });
  b.extrude("gold", starShape(r * 0.72), r * 0.14, x, h * 0.88, z);
  b.sphere("portal", r * 0.38, x, h * 0.5, z, { segments: 9, sy: 1.15 });
  b.torus("glowCyan", r * 0.42, r * 0.05, x, h * 0.5, z, {});
  b.sphere("glowMagenta", r * 0.11, x, h * 0.96, z + r * 0.1, { segments: 6 });
}

function arcaneLamp(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("stoneDark", r * 0.34, r * 0.46, h * 0.1, 6, x, 0, z);
  b.cyl("obsidian", r * 0.11, r * 0.18, h * 0.62, 6, x, h * 0.1, z);
  b.torus("gold", r * 0.26, r * 0.06, x, h * 0.74, z, { rx: Math.PI / 2 });
  b.sphere("glowCyan", r * 0.2, x, h * 0.82, z, { segments: 7 });
  b.octa("glowMagenta", r * 0.12, x, h * 0.98, z, { sy: 1.9 });
  b.sphere("glowViolet", r * 0.08, x + r * 0.36, h * 0.66, z + r * 0.12, { segments: 5 });
}

function obsidianSpire(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("obsidian", r * 0.5, x, r * 0.14, z, { sy: 0.5, sx: 1.2 });
  b.extrude("obsidian", starShape(r * 0.84), r * 0.12, x, h * 0.08, z, { ry: 0.4 });
  b.octa("crystalDark", r * 0.22, x, h * 0.56, z, { sy: h / (r * 0.44) });
  b.sphere("glowViolet", r * 0.09, x, h * 0.86, z, { segments: 5 });
  b.octa("glowCyan", r * 0.1, x + r * 0.42, h * 0.26, z + r * 0.24, { sy: 1.8 });
}

export const populateArcanumBiome: BiomeGenerator = (b, dims, layout) => {
  const { planner } = createBiomeKit(b, dims, layout);

  // Portal shrines frame the arcane approach.
  for (const site of planner.findSites({
    radius: 0.026,
    height: 0.045,
    count: 2,
    step: 0.04,
    gap: 0.005,
    preferred: [
      { x: 0.03, z: 0.2 },
      { x: -0.11, z: 0.14 },
    ],
  })) {
    portalShrine(b, site.x, site.z, site.radius, 0.045);
  }

  // Astral orrery pedestals as secondary landmarks.
  for (const site of planner.findSites({
    radius: 0.026,
    height: 0.052,
    count: 3,
    step: 0.04,
    gap: 0.004,
  })) {
    orreryPedestal(b, site.x, site.z, site.radius, 0.052);
  }

  // Rune monoliths and obsidian star spires.
  for (const site of planner.findSites({
    radius: 0.02,
    height: 0.042,
    count: 4,
    step: 0.034,
    gap: 0.0035,
  })) {
    runeMonolith(b, site.x, site.z, site.radius, 0.042);
  }
  for (const site of planner.findSites({
    radius: 0.015,
    height: 0.046,
    count: 5,
    step: 0.03,
    gap: 0.003,
  })) {
    obsidianSpire(b, site.x, site.z, site.radius, 0.046);
  }

  // Crystal clusters and arcane lamps fill every remaining pocket.
  for (const site of planner.findSites({
    radius: 0.016,
    height: 0.03,
    count: 9,
    step: 0.028,
    gap: 0.0025,
  })) {
    crystalCluster(b, site.x, site.z, site.radius, 0.03);
  }
  for (const site of planner.findSites({
    radius: 0.009,
    height: 0.028,
    count: 8,
    step: 0.024,
    gap: 0.002,
  })) {
    arcaneLamp(b, site.x, site.z, site.radius, 0.028);
  }
};
