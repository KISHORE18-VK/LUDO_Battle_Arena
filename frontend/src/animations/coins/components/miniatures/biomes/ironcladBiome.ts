/* IRONCLAD biome population — Tidebreaker's wave-washed shallows.
 * Fishing skiffs, moored buoys, coral gardens, kelp beds, sea stacks, crates,
 * treasure chests and breaking surf crowd the water around the iron bastion. */

import type { MiniBuilder } from "@/animations/coins/environment/miniatureBuilder";
import { createBiomeKit, sailShape, type BiomeGenerator } from "./shared";

function surfRing(b: MiniBuilder, x: number, z: number, r: number, y = 0): void {
  b.torus("waterFoam", r, r * 0.13, x, y + r * 0.05, z, {
    rx: Math.PI / 2,
    radialSegments: 5,
    tubularSegments: 14,
  });
  b.torus("water", r * 0.74, r * 0.16, x, y + r * 0.08, z, {
    rx: Math.PI / 2,
    radialSegments: 5,
    tubularSegments: 12,
  });
}

function rowboat(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  // Teardrop wooden hull with iron ribs.
  b.sphere("wood", r * 0.42, x, h * 0.22, z, { sx: 2.3, sy: 0.7, sz: 0.9, segments: 9 });
  b.sphere("waterFoam", r * 0.4, x, h * 0.14, z, { sx: 2.4, sy: 0.25, sz: 0.98, segments: 8 });
  b.box("ironDark", r * 0.18, h * 0.1, r * 0.74, x, h * 0.38, z, {});
  b.box("wood", r * 1.5, h * 0.07, r * 0.1, x, h * 0.34, z - r * 0.12);
  b.box("wood", r * 1.5, h * 0.07, r * 0.1, x, h * 0.34, z + r * 0.12);
  // Mast, sail and pennant.
  b.cyl("wood", r * 0.045, r * 0.07, h * 0.9, 6, x - r * 0.1, h * 0.36, z);
  b.extrude("sail", sailShape(r * 0.86, h * 0.46), r * 0.04, x - r * 0.06, h * 0.76, z);
  b.boxCenter("bronze", r * 0.6, r * 0.035, r * 0.045, x - r * 0.06, h * 0.76, z);
  b.boxCenter("tealGlow", r * 0.26, h * 0.07, r * 0.05, x + r * 0.86, h * 0.86, z, { rz: 0.3 });
  // Oars lashed along the gunwale.
  b.cyl("wood", r * 0.035, r * 0.045, r * 1.25, 5, x + r * 0.2, h * 0.4, z + r * 0.28, {
    rz: Math.PI / 2 - 0.2,
  });
  b.cyl("wood", r * 0.035, r * 0.045, r * 1.25, 5, x + r * 0.2, h * 0.4, z - r * 0.28, {
    rz: Math.PI / 2 - 0.2,
  });
  surfRing(b, x, z, r * 1.02, 0);
}

function buoy(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.sphere("bronze", r * 0.46, x, h * 0.18, z, { sy: 0.74, segments: 8 });
  b.cyl("iron", r * 0.34, r * 0.44, h * 0.12, 8, x, h * 0.24, z);
  b.cyl("rust", r * 0.26, r * 0.3, h * 0.1, 8, x, h * 0.33, z);
  // Open iron lantern cage with glowing core.
  b.cyl("ironDark", r * 0.05, r * 0.06, h * 0.42, 5, x, h * 0.4, z);
  b.cone("ironDark", r * 0.3, h * 0.16, 6, x, h * 0.86, z);
  b.sphere("tealGlow", r * 0.2, x, h * 0.66, z, { segments: 7 });
  b.torus("bronze", r * 0.28, r * 0.04, x, h * 0.6, z, { rx: Math.PI / 2 });
  b.sphere("waterFoam", r * 0.52, x, r * 0.08, z, { sy: 0.16, segments: 8 });
}

function coralGarden(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("stone", r * 0.46, x, r * 0.14, z, { sy: 0.5, sx: 1.15 });
  // Branching coral fans in coral / coralPink.
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2 + x * 11.3;
    const key = index % 2 === 0 ? "coral" : "coralPink";
    const bx = x + Math.cos(angle) * r * 0.34;
    const bz = z + Math.sin(angle) * r * 0.28;
    const height = h * (0.55 + (index % 3) * 0.22);
    b.cyl(key, r * 0.08, r * 0.14, height, 5, bx, r * 0.1, bz, {
      rz: Math.cos(angle) * 0.35,
      rx: Math.sin(angle) * 0.35,
    });
    b.sphere(key, r * 0.2, bx, r * 0.1 + height, bz, {
      sx: 1.2,
      sy: 0.66,
      sz: 0.86,
      segments: 6,
    });
    b.sphere(key, r * 0.13, bx + Math.cos(angle) * r * 0.2, r * 0.1 + height * 0.72, bz + Math.sin(angle) * r * 0.16, {
      segments: 5,
    });
  }
  b.sphere("tealGlow", r * 0.1, x, h * 0.62, z + r * 0.18, { segments: 5 });
  b.sphere("tealGlow", r * 0.08, x - r * 0.32, h * 0.38, z + r * 0.22, { segments: 5 });
  b.torus("waterFoam", r * 0.56, r * 0.09, x, r * 0.04, z, {
    rx: Math.PI / 2,
    radialSegments: 5,
    tubularSegments: 14,
  });
}

function kelpBed(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + 0.7;
    const kx = x + Math.cos(angle) * r * 0.36;
    const kz = z + Math.sin(angle) * r * 0.3;
    const height = h * (0.62 + (index % 2) * 0.36);
    const bend = (index % 2 === 0 ? 1 : -1) * r * 0.16;
    b.tube(
      "kelp",
      [
        [0, 0, 0],
        [bend, height * 0.35, bend * 0.4],
        [bend * 0.6, height * 0.68, -bend * 0.3],
        [bend * 1.15, height, bend * 0.25],
      ],
      r * 0.16,
      kx,
      0,
      kz,
      { segments: 7, radialSegments: 4 },
    );
    b.sphere("kelp", r * 0.26, kx + bend * 1.15, height, kz + bend * 0.25, {
      sx: 0.7,
      sy: 1.35,
      sz: 0.5,
      segments: 5,
    });
    b.sphere("kelp", r * 0.22, kx + bend * 0.6, height * 0.68, kz - bend * 0.3, {
      sx: 0.7,
      sy: 1.25,
      sz: 0.5,
      segments: 5,
    });
  }
  b.torus("waterFoam", r * 0.46, r * 0.07, x, r * 0.04, z, {
    rx: Math.PI / 2,
    radialSegments: 5,
    tubularSegments: 12,
  });
}

function seaStack(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.dodeca("stone", r * 0.62, x, h * 0.3, z, { sx: 0.96, sy: h / (r * 1.2), sz: 1.06, ry: 0.4 });
  b.ico("stone", r * 0.42, x + r * 0.32, h * 0.74, z + r * 0.08, {
    sx: 0.86,
    sy: h / (r * 0.9),
    sz: 0.9,
    ry: 1.1,
  });
  b.ico("ironDark", r * 0.26, x - r * 0.36, h * 0.24, z + r * 0.2, { sy: 0.6 });
  b.cone("kelp", r * 0.24, h * 0.2, 6, x - r * 0.08, h * 0.8, z - r * 0.12);
  b.sphere("tealGlow", r * 0.08, x + r * 0.2, h * 1.01, z, { segments: 5 });
  surfRing(b, x, z, r * 0.86, 0);
}

function treasureChest(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.box("wood", r * 1.2, h * 0.52, r * 0.82, x, h * 0.06, z);
  b.cyl("wood", r * 0.41, r * 0.41, r * 1.2, 10, x, h * 0.58, z, { rz: Math.PI / 2 });
  // Iron straps, bronze lock and glowing gold spill.
  b.box("ironDark", r * 0.16, h * 0.62, r * 0.86, x - r * 0.42, h * 0.04, z);
  b.box("ironDark", r * 0.16, h * 0.62, r * 0.86, x + r * 0.42, h * 0.04, z);
  b.box("bronze", r * 0.24, h * 0.24, r * 0.1, x, h * 0.3, z + r * 0.42);
  b.sphere("lanternGlow", r * 0.11, x + r * 0.2, h * 0.72, z + r * 0.16, { segments: 5 });
  b.sphere("lanternGlow", r * 0.08, x - r * 0.2, h * 0.7, z + r * 0.16, { segments: 5 });
  b.sphere("lanternGlow", r * 0.09, x, h * 0.82, z - r * 0.04, { segments: 5 });
  surfRing(b, x, z, r * 0.86, 0);
}

function crateStack(b: MiniBuilder, x: number, z: number, r: number, h: number): void {
  b.box("wood", r * 1.0, h * 0.46, r * 0.9, x, 0, z, { ry: 0.2 });
  b.box("ironDark", r * 1.04, h * 0.08, r * 0.94, x, h * 0.18, z, { ry: 0.2 });
  b.box("wood", r * 0.78, h * 0.38, r * 0.72, x + r * 0.1, h * 0.46, z - r * 0.05, { ry: -0.35 });
  b.box("wood", r * 0.62, h * 0.3, r * 0.58, x - r * 0.74, 0, z + r * 0.22, { ry: 0.6 });
  b.cyl("rust", r * 0.2, r * 0.24, h * 0.5, 8, x + r * 0.76, 0, z + r * 0.34);
  b.sphere("waterFoam", r * 0.82, x, r * 0.04, z, { sy: 0.12, segments: 7 });
}

export const populateIroncladBiome: BiomeGenerator = (b, dims, layout) => {
  const { planner } = createBiomeKit(b, dims, layout);

  // Fishing skiffs riding the swell.
  for (const site of planner.findSites({
    radius: 0.038,
    height: 0.058,
    count: 2,
    step: 0.045,
    gap: 0.005,
    preferred: [
      { x: 0.02, z: 0.225 },
      { x: -0.13, z: 0.155 },
    ],
  })) {
    rowboat(b, site.x, site.z, site.radius, 0.058);
  }

  // Sea stacks, buoys and treasure chests.
  for (const site of planner.findSites({
    radius: 0.024,
    height: 0.056,
    count: 4,
    step: 0.038,
    gap: 0.004,
  })) {
    seaStack(b, site.x, site.z, site.radius, 0.056);
  }
  for (const site of planner.findSites({
    radius: 0.013,
    height: 0.044,
    count: 6,
    step: 0.032,
    gap: 0.003,
  })) {
    buoy(b, site.x, site.z, site.radius, 0.044);
  }
  for (const site of planner.findSites({
    radius: 0.014,
    height: 0.02,
    count: 4,
    step: 0.032,
    gap: 0.003,
  })) {
    treasureChest(b, site.x, site.z, site.radius, 0.02);
  }

  // Coral gardens and kelp beds crowd the shallows.
  for (const site of planner.findSites({
    radius: 0.02,
    height: 0.03,
    count: 8,
    step: 0.03,
    gap: 0.0025,
  })) {
    coralGarden(b, site.x, site.z, site.radius, 0.03);
  }
  for (const site of planner.findSites({
    radius: 0.014,
    height: 0.044,
    count: 8,
    step: 0.028,
    gap: 0.0025,
  })) {
    kelpBed(b, site.x, site.z, site.radius, 0.044);
  }
  for (const site of planner.findSites({
    radius: 0.013,
    height: 0.022,
    count: 7,
    step: 0.026,
    gap: 0.002,
  })) {
    crateStack(b, site.x, site.z, site.radius, 0.022);
  }
};
