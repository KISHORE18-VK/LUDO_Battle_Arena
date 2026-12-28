/* NORTHWOLF biome population — Frostfang Hold's frozen tundra.
 * Snow drifts blanket every gap around the hold, dotted with snow-laden pines,
 * snowmen sentries, igloos, frozen crystal spires and snow-capped bushes. */

import type { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { createBiomeKit, type BiomeGenerator } from "./shared";

function snowDrift(b: MiniBuilder, x: number, z: number, r: number): void {
  b.sphere("snow", r, x, r * 0.07, z, { sx: 1.4, sy: 0.22, sz: 1.05, segments: 12 });
  b.sphere("frost", r * 0.66, x + r * 0.5, r * 0.05, z + r * 0.26, {
    sx: 1.28,
    sy: 0.18,
    sz: 1.0,
    segments: 10,
  });
  b.sphere("snow", r * 0.55, x - r * 0.52, r * 0.07, z - r * 0.18, {
    sx: 1.22,
    sy: 0.24,
    sz: 0.95,
    segments: 10,
  });
}

function snowPine(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("roofWood", r * 0.12, r * 0.17, h * 0.32, 6, x, 0, z);
  b.cone("pine", r * 0.66, h * 0.36, 8, x, h * 0.22, z);
  b.cone("snow", r * 0.58, h * 0.3, 8, x, h * 0.26, z);
  b.cone("pine", r * 0.52, h * 0.34, 8, x, h * 0.45, z);
  b.cone("snow", r * 0.44, h * 0.28, 8, x, h * 0.49, z);
  b.cone("pine", r * 0.38, h * 0.32, 8, x, h * 0.66, z);
  b.cone("snow", r * 0.3, h * 0.24, 8, x, h * 0.7, z);
  b.sphere("iceGlow", r * 0.07, x, h * 0.95, z, { segments: 5 });
}

function snowBush(b: MiniBuilder, x: number, z: number, r: number): void {
  b.ico("pine", r * 0.62, x, r * 0.34, z, { sx: 1.15, sy: 0.72, sz: 1.05 });
  b.ico("snow", r * 0.66, x + r * 0.2, r * 0.52, z + r * 0.1, { sx: 1.1, sy: 0.62, sz: 1.0 });
  b.ico("snow", r * 0.44, x - r * 0.42, r * 0.38, z + r * 0.18, { sx: 1.1, sy: 0.66, sz: 0.95 });
  b.ico("frost", r * 0.3, x + r * 0.1, r * 0.24, z - r * 0.46, { sy: 0.6 });
  b.sphere("amberGlow", r * 0.08, x - r * 0.2, r * 0.62, z + r * 0.22, { segments: 5 });
}

function snowman(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  const base = r * 0.72;
  b.sphere("snow", base, x, base * 0.82, z, { sy: 0.9, segments: 9 });
  b.sphere("snow", base * 0.74, x, base * 1.62, z, { sy: 0.95, segments: 9 });
  b.sphere("snow", base * 0.56, x, base * 2.36, z, { sy: 0.96, segments: 9 });
  // Carrot nose pointing forward (+Z faces the camera).
  b.cone("carrot", base * 0.16, base * 0.62, 6, x, base * 2.36, z + base * 0.5, {
    rx: Math.PI / 2,
  });
  // Coal eyes, smile and buttons.
  for (const side of [-1, 1]) {
    b.sphere("stoneDark", base * 0.085, x + side * base * 0.22, base * 2.58, z + base * 0.48, {
      segments: 5,
    });
  }
  for (let index = 0; index < 3; index += 1) {
    b.sphere("stoneDark", base * 0.07, x, base * (1.48 + index * 0.28), z + base * (0.68 - index * 0.03), {
      segments: 5,
    });
  }
  // Twig arms.
  b.cyl("roofWood", r * 0.04, r * 0.055, r * 0.9, 5, x - base * 0.9, base * 1.62, z, {
    rz: Math.PI / 2 - 0.35,
  });
  b.cyl("roofWood", r * 0.04, r * 0.055, r * 0.86, 5, x + base * 0.9, base * 1.62, z, {
    rz: -Math.PI / 2 + 0.35,
  });
  // Little frost crown.
  b.cyl("frost", base * 0.4, base * 0.5, base * 0.16, 8, x, base * 2.72, z, {});
  b.sphere("iceGlow", base * 0.12, x, base * 2.94, z, { segments: 5 });
  b.sphere("snow", base, x, base * 0.06, z, { sx: 1.35, sy: 0.22, sz: 1.25, segments: 7 });
  void h;
}

function igloo(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.sphere("snow", r * 0.92, x, r * 0.3, z, { sy: 0.72, segments: 10 });
  b.sphere("frost", r * 0.95, x, r * 0.24, z, { sy: 0.2, segments: 8 });
  // Block seams.
  for (let row = 0; row < 3; row += 1) {
    const y = r * (0.3 + row * 0.22);
    const ring = r * Math.sqrt(Math.max(0.1, 1 - (row * 0.26 + 0.2) ** 2));
    sringSeams(b, x, y, z, ring * 0.9, r * 0.9, 4 + row);
  }
  // Arched entrance tunnel facing the camera.
  b.cyl("snow", r * 0.4, r * 0.44, r * 0.56, 8, x, 0, z + r * 0.78, { rx: Math.PI / 2 });
  b.cyl("stoneDark", r * 0.26, r * 0.28, r * 0.12, 8, x, r * 0.02, z + r * 1.05, { rx: Math.PI / 2 });
  b.sphere("amberGlow", r * 0.07, x + r * 0.36, r * 0.42, z + r * 0.84, { segments: 5 });
  b.cone("ice", r * 0.1, h * 0.2, 5, x, r * 0.86, z, {});
}

function sringSeams(
  b: MiniBuilder,
  x: number,
  y: number,
  z: number,
  radius: number,
  depthRadius: number,
  count: number,
): void {
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    b.boxCenter(
      "frost",
      radius * 0.18,
      radius * 0.07,
      depthRadius * 0.12,
      x + Math.cos(angle) * radius,
      y,
      z + Math.sin(angle) * depthRadius,
      { ry: -angle },
    );
  }
}

function iceSpire(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("stoneDark", r * 0.42, x, r * 0.16, z, { sy: 0.45 });
  b.octa("ice", r * 0.3, x - r * 0.16, h * 0.4, z, { sy: h / (r * 0.6), ry: 0.4 });
  b.octa("ice", r * 0.38, x + r * 0.14, h * 0.55, z + r * 0.08, { sy: h / (r * 0.76), ry: 0.2 });
  b.octa("iceGlow", r * 0.18, x + r * 0.34, h * 0.34, z - r * 0.12, { sy: 2.0 });
  b.octa("ice", r * 0.14, x - r * 0.32, h * 0.24, z + r * 0.16, { sy: 1.7 });
  b.sphere("snow", r * 0.46, x, r * 0.08, z, { sy: 0.3, segments: 7 });
}

function frostLantern(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.cyl("stoneDark", r * 0.24, r * 0.36, h * 0.14, 6, x, 0, z);
  b.cyl("wood", r * 0.1, r * 0.14, h * 0.62, 6, x, h * 0.12, z);
  b.box("stoneDark", r * 0.42, h * 0.07, r * 0.42, x, h * 0.72, z);
  b.sphere("amberGlow", r * 0.18, x, h * 0.8, z, { segments: 6 });
  b.cone("snow", r * 0.36, h * 0.12, 6, x, h * 0.84, z);
}

export const populateNorthwolfBiome: BiomeGenerator = (b, dims, layout) => {
  const { planner } = createBiomeKit(b, dims, layout);

  // A few low, flat snow drift ridges over the painted snow-and-grass tundra;
  // kept sparse so the green grass and snow fields stay the main ground read.
  for (const site of planner.findSites({
    radius: 0.022,
    height: 0.009,
    count: 2,
    step: 0.05,
    gap: 0.004,
  })) {
    snowDrift(b, site.x, site.z, site.radius);
  }
  for (const site of planner.findSites({
    radius: 0.012,
    height: 0.006,
    count: 3,
    step: 0.034,
    gap: 0.003,
  })) {
    snowDrift(b, site.x, site.z, site.radius);
  }

  // Igloo village sentinels.
  for (const site of planner.findSites({
    radius: 0.028,
    height: 0.034,
    count: 3,
    step: 0.04,
    gap: 0.004,
    preferred: [
      { x: 0.055, z: 0.205 },
      { x: -0.12, z: 0.14 },
      { x: 0.19, z: 0.09 },
    ],
  })) {
    igloo(b, site.x, site.z, site.radius, 0.034);
  }

  // Snowmen guarding the corners of the hold.
  for (const site of planner.findSites({
    radius: 0.016,
    height: 0.05,
    count: 3,
    step: 0.035,
    gap: 0.004,
    preferred: [
      { x: -0.03, z: 0.235 },
      { x: 0.14, z: 0.155 },
      { x: -0.2, z: 0.06 },
    ],
  })) {
    snowman(b, site.x, site.z, site.radius, 0.05);
  }

  // Snow-laden pines ring the hold.
  for (const site of planner.findSites({
    radius: 0.024,
    height: 0.078,
    count: 7,
    step: 0.034,
    gap: 0.0035,
  })) {
    snowPine(b, site.x, site.z, site.radius, 0.078);
  }
  for (const site of planner.findSites({
    radius: 0.016,
    height: 0.052,
    count: 7,
    step: 0.028,
    gap: 0.003,
  })) {
    snowPine(b, site.x, site.z, site.radius, 0.052);
  }

  // Frozen crystal spires and snow-capped bushes fill the smallest pockets.
  for (const site of planner.findSites({
    radius: 0.014,
    height: 0.04,
    count: 6,
    step: 0.028,
    gap: 0.0025,
  })) {
    iceSpire(b, site.x, site.z, site.radius, 0.04);
  }
  for (const site of planner.findSites({
    radius: 0.013,
    height: 0.018,
    count: 9,
    step: 0.024,
    gap: 0.002,
  })) {
    snowBush(b, site.x, site.z, site.radius);
  }
  for (const site of planner.findSites({
    radius: 0.008,
    height: 0.03,
    count: 5,
    step: 0.022,
    gap: 0.002,
  })) {
    frostLantern(b, site.x, site.z, site.radius, 0.03);
  }
};
