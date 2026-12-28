/* VALKYRIE biome population — Aetherhold's cloud sea.
 * Fills the whole wedge around the celestial citadel with rolling cloud
 * banks, floating shrines, crystal prayer spires and a golden sky-galley. */

import type { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { createBiomeKit, sailShape, type BiomeGenerator } from "./shared";

function cloudPuff(b: MiniBuilder, x: number, z: number, radius: number, height: number): void {
  const lobes = 5;
  for (let index = 0; index < lobes; index += 1) {
    const angle = (index / lobes) * Math.PI * 2 + x * 13.7 + z * 7.1;
    const lobeRadius = radius * (0.27 + b.rand() * 0.09);
    b.sphere(
      index % 3 === 0 ? "cloudShade" : "cloud",
      lobeRadius,
      x + Math.cos(angle) * radius * 0.4,
      height * 0.34 + (index % 2) * height * 0.1,
      z + Math.sin(angle) * radius * 0.32,
      { sx: 1.32, sy: 0.62, sz: 1.0, segments: 7 },
    );
  }
  b.sphere("cloud", radius * 0.34, x, height * 0.48, z, {
    sx: 1.18,
    sy: 0.64,
    sz: 1.02,
    segments: 7,
  });
}

function skyShip(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  // Gilded hull floating on its own cloud cushion.
  b.sphere("gold", r * 0.34, x, h * 0.25, z, { sx: 2.4, sy: 0.52, sz: 0.78, segments: 10 });
  b.sphere("goldGlow", r * 0.22, x, h * 0.21, z, { sx: 2.65, sy: 0.4, sz: 0.6, segments: 8 });
  b.sphere("gold", r * 0.14, x + r * 0.7, h * 0.32, z, { sy: 0.85, segments: 7 });
  b.sphere("gold", r * 0.13, x - r * 0.7, h * 0.33, z, { sy: 0.85, segments: 7 });
  b.cyl("gold", 0, r * 0.07, r * 0.24, 6, x + r * 0.68, h * 0.34, z, { rz: -Math.PI / 2 });
  // Deckhouse and golden mast spars.
  b.box("marble", r * 1.05, h * 0.07, r * 0.32, x, h * 0.4, z);
  b.box("gold", r * 0.26, h * 0.08, r * 0.36, x - r * 0.24, h * 0.47, z);
  b.cyl("gold", r * 0.04, r * 0.055, h * 0.5, 6, x - r * 0.28, h * 0.42, z);
  b.cyl("gold", r * 0.036, r * 0.05, h * 0.42, 6, x + r * 0.24, h * 0.42, z);
  // Billowing ivory main sail and celestial-blue jib.
  b.extrude("marble", sailShape(r * 0.68, h * 0.34), r * 0.055, x - r * 0.2, h * 0.5, z);
  b.extrude("roofBlue", sailShape(r * 0.48, h * 0.27), r * 0.045, x + r * 0.27, h * 0.48, z);
  b.boxCenter("gold", r * 0.76, r * 0.035, r * 0.055, x - r * 0.2, h * 0.5, z);
  b.boxCenter("gold", r * 0.54, r * 0.03, r * 0.05, x + r * 0.27, h * 0.48, z);
  // Silver outrigger wings.
  b.boxCenter("silver", r * 0.52, r * 0.035, r * 0.22, x - r * 0.18, h * 0.35, z + r * 0.22, {
    ry: 0.35,
    rz: 0.15,
  });
  b.boxCenter("silver", r * 0.52, r * 0.035, r * 0.22, x - r * 0.18, h * 0.35, z - r * 0.22, {
    ry: -0.35,
    rz: 0.15,
  });
  // Lantern globes and aether crystals.
  b.sphere("goldGlow", r * 0.06, x - r * 0.82, h * 0.56, z, { segments: 6 });
  b.sphere("roseGlow", r * 0.055, x + r * 0.02, h * 0.44, z + r * 0.18, { segments: 6 });
  b.octa("skyGlow", r * 0.075, x + r * 0.02, h * 0.49, z - r * 0.05, { sy: 1.5 });
  // Cloud cushion and trailing wake.
  b.sphere("cloud", r * 0.3, x - r * 0.25, h * 0.1, z + r * 0.1, {
    sx: 1.5,
    sy: 0.5,
    sz: 0.9,
    segments: 7,
  });
  b.sphere("cloudShade", r * 0.24, x + r * 0.28, h * 0.1, z - r * 0.04, {
    sx: 1.4,
    sy: 0.5,
    sz: 0.9,
    segments: 7,
  });
  b.sphere("cloud", r * 0.2, x + r * 0.66, h * 0.12, z + r * 0.12, {
    sx: 1.3,
    sy: 0.5,
    sz: 0.8,
    segments: 6,
  });
}

function skyShrine(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("marbleShade", r * 0.52, r * 0.66, h * 0.12, 8, x, 0, z);
  b.cyl("marble", r * 0.34, r * 0.44, h * 0.14, 8, x, h * 0.12, z);
  b.cyl("marble", r * 0.2, r * 0.26, h * 0.46, 8, x, h * 0.26, z);
  b.torus("gold", r * 0.26, r * 0.055, x, h * 0.73, z, {
    rx: Math.PI / 2,
    radialSegments: 6,
    tubularSegments: 12,
  });
  b.boxCenter("gold", r * 0.95, r * 0.075, r * 0.12, x, h * 0.73, z);
  b.sphere("skyGlow", r * 0.27, x, h * 0.82, z, { segments: 8 });
  b.octa("goldGlow", r * 0.1, x, h * 0.95, z, { sy: 1.6 });
  b.sphere("cloud", r * 0.38, x + r * 0.46, r * 0.34, z + r * 0.28, { sy: 0.55, segments: 6 });
  b.sphere("cloudShade", r * 0.32, x - r * 0.48, r * 0.3, z + r * 0.26, { sy: 0.55, segments: 6 });
}

function prayerSpire(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("gold", r * 0.28, r * 0.44, h * 0.2, 6, x, 0, z);
  b.torus("gold", r * 0.38, r * 0.075, x, h * 0.22, z, {
    rx: Math.PI / 2,
    radialSegments: 6,
    tubularSegments: 12,
  });
  b.cyl("skyGlow", r * 0.08, r * 0.32, h * 0.5, 6, x, h * 0.22, z);
  b.cone("skyGlow", r * 0.19, h * 0.28, 6, x, h * 0.72, z);
  b.sphere("cloud", r * 0.34, x + r * 0.42, r * 0.34, z + r * 0.18, { sy: 0.5, segments: 6 });
  b.sphere("cloud", r * 0.3, x - r * 0.4, r * 0.3, z - r * 0.16, { sy: 0.5, segments: 6 });
}

function pearlCluster(b: MiniBuilder, x: number, z: number, r: number): void {
  b.sphere("cloud", r * 0.38, x, r * 0.22, z + r * 0.2, { sy: 0.55, segments: 6 });
  b.sphere("marble", r * 0.42, x, r * 0.38, z, { segments: 6 });
  b.octa("goldGlow", r * 0.28, x + r * 0.36, r * 0.42, z, { sy: 1.4 });
  b.sphere("skyGlow", r * 0.23, x - r * 0.33, r * 0.34, z + r * 0.12, { segments: 6 });
  b.octa("roseGlow", r * 0.14, x + r * 0.08, r * 0.72, z - r * 0.08, { sy: 1.6 });
}

export const populateValkyrieBiome: BiomeGenerator = (b, dims, layout) => {
  const { planner } = createBiomeKit(b, dims, layout);

  // Golden sky-galley as the landmark foreground vehicle.
  const shipSites = planner.findSites({
    radius: 0.062,
    height: 0.09,
    count: 1,
    step: 0.04,
    gap: 0.005,
    preferred: [
      { x: 0.015, z: 0.225 },
      { x: -0.04, z: 0.205 },
      { x: 0.075, z: 0.175 },
      { x: 0.0, z: 0.18 },
    ],
  });
  for (const site of shipSites) skyShip(b, site.x, site.z, site.radius, 0.09);

  // Long cloud banks fill the wedge like a sea of clouds.
  for (const site of planner.findSites({
    radius: 0.036,
    height: 0.026,
    count: 9,
    step: 0.045,
    gap: 0.003,
  })) {
    cloudPuff(b, site.x, site.z, site.radius, 0.026);
  }
  for (const site of planner.findSites({
    radius: 0.023,
    height: 0.02,
    count: 9,
    step: 0.032,
    gap: 0.0025,
  })) {
    cloudPuff(b, site.x, site.z, site.radius, 0.02);
  }

  // Floating marble shrines tucked into the remaining pockets.
  for (const site of planner.findSites({
    radius: 0.023,
    height: 0.062,
    count: 4,
    step: 0.04,
    gap: 0.004,
  })) {
    skyShrine(b, site.x, site.z, site.radius, 0.062);
  }

  // Crystal prayer spires and pearl-like stardust along the edges.
  for (const site of planner.findSites({
    radius: 0.012,
    height: 0.04,
    count: 7,
    step: 0.03,
    gap: 0.0025,
  })) {
    prayerSpire(b, site.x, site.z, site.radius, 0.04);
  }
  for (const site of planner.findSites({
    radius: 0.009,
    height: 0.015,
    count: 10,
    step: 0.024,
    gap: 0.002,
  })) {
    pearlCluster(b, site.x, site.z, site.radius);
  }
};
