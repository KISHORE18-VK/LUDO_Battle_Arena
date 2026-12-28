/* HOUSE 4 — ARCANUM: Astralis, the Arcane Crystal Fortress.
 * An obsidian gothic cathedral-fortress built around a levitating crystal
 * orrery: pointed portal and rose window, flying buttresses, crystal-crowned
 * twin towers, a floating segmented spire with orbiting rings, rune circle,
 * portal shrine and drifting arcane calculus shards. */

import { MiniBuilder, crystalShard } from "@/animations/coins/environment/miniatureBuilder";
import {
  archShape,
  bannerShape,
  diamondMotif,
  footprintBounds,
  gableShape,
  stairs,
  type MiniatureGenerator,
} from "./generatorTypes";

function arcanumTower(
  b: MiniBuilder,
  x: number,
  z: number,
  radius: number,
  towerH: number,
  W: number,
  U: number,
  H: number,
  seed: number,
): void {
  const shaft = towerH * 0.74;
  b.cyl("obsidian", radius * 1.12, radius * 1.22, H * 0.035, 8, x, 0, z);
  b.cyl("stoneDark", radius * 0.84, radius, shaft * 0.55, 8, x, 0, z);
  b.cyl("stonePurple", radius * 0.76, radius * 0.86, shaft * 0.45, 8, x, shaft * 0.55, z, { ry: Math.PI / 8 });
  b.torus("trim", radius * 0.92, U * 0.9, x, shaft * 0.55, z, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 12 });
  b.torus("trim", radius * 0.88, U * 0.8, x, shaft * 0.94, z, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 12 });
  // Open belfry ring with glowing arcane fire.
  b.cyl("stonePurple", radius * 1.02, radius * 0.88, U * 2.2, 8, x, shaft * 0.94, z, { ry: Math.PI / 8 });
  b.cyl("glowViolet", radius * 0.58, radius * 0.62, U * 3.4, 8, x, shaft * 0.94, z);
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(
      "obsidian",
      radius * 0.2,
      U * 3.8,
      radius * 0.2,
      x + Math.cos(angle) * radius * 0.7,
      shaft * 0.94,
      z + Math.sin(angle) * radius * 0.7,
      { ry: -angle },
    );
    b.octa(index % 2 ? "glowMagenta" : "glowCyan", U * 1.2, x + Math.cos(angle) * radius * 0.92, shaft * 0.94 + U * 3.2, z + Math.sin(angle) * radius * 0.92, { sy: 1.5 });
  }
  // Crystal-crowned spire.
  const crownY = shaft * 0.94 + U * 4.2;
  b.cyl("stonePurple", radius * 1.08, radius * 0.9, U * 1.6, 8, x, crownY, z, { ry: Math.PI / 8 });
  b.cone("crystal", radius * 1.02, towerH * 0.42, 6, x, crownY + U * 1.6, z);
  b.cone("crystalDark", radius * 0.52, towerH * 0.26, 6, x, crownY + U * 1.6 + towerH * 0.26, z, { ry: 0.5 });
  const tipY = crownY + U * 1.6 + towerH * 0.42;
  b.octa(seed % 2 ? "glowMagenta" : "glowCyan", U * 1.9, x, tipY + U * 2.4, z, { sy: 1.8, sz: 0.8 });
  b.torus(seed % 2 ? "glowViolet" : "glowMagenta", radius * 0.72, U * 0.55, x, crownY + towerH * 0.26, z, { rx: Math.PI / 2 + 0.25, rz: seed * 0.3 });
  // Tall glowing lancets around the shaft.
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((angle) => {
    b.box(
      "glowViolet",
      radius * 0.26,
      shaft * 0.3,
      U * 0.7,
      x + Math.sin(angle) * radius * 0.79,
      shaft * 0.28,
      z + Math.cos(angle) * radius * 0.79,
      { ry: angle },
    );
  });
  // Hanging banner and crystal lantern on the front.
  b.extrude("banner", bannerShape(W * 0.036, H * 0.105), U * 0.6, x - radius * 0.72, shaft * 0.44, z + radius * 0.92 + U * 0.4);
  b.cyl("trim", U * 0.75, U * 0.75, H * 0.07, 6, x + radius * 0.9, 0, z + radius * 0.9);
  b.octa("glowCyan", U * 1.55, x + radius * 0.9, H * 0.07 + U * 2.1, z + radius * 0.9, { sy: 1.6 });
}

export const buildArcanum: MiniatureGenerator = (b, dims) => {
  const { W, D, H, U } = footprintBounds(dims);

  /* -------------------------- obsidian rock base ------------------------- */
  b.cyl("obsidian", W * 0.28, W * 0.37, H * 0.06, 7, 0, 0, -D * 0.04);
  const shards: Array<[number, number, number, number]> = [
    [-0.4, 0.13, 0.11, 0.6], [-0.33, 0.3, 0.08, 0.5], [-0.14, 0.4, 0.07, 0.42],
    [0.15, 0.4, 0.075, 0.46], [0.35, 0.3, 0.09, 0.55], [0.41, 0.08, 0.1, 0.64],
    [0.34, -0.2, 0.11, 0.72], [-0.36, -0.17, 0.11, 0.68], [-0.19, -0.36, 0.085, 0.8],
    [0.18, -0.37, 0.09, 0.84], [0.0, -0.4, 0.1, 0.7],
  ];
  shards.forEach(([nx, nz, size, yFactor], index) => {
    b.rock(index % 3 === 0 ? "stonePurple" : "obsidian", W * size, nx * W, H * yFactor * 0.14, nz * D, {
      sy: 0.66,
      ry: index * 1.1,
      shape: index % 2 ? "octa" : "dodeca",
    });
  });

  // Rune circle inscribed directly on the ground as thin glowing energy lines.
  const runeRadius = W * 0.33;
  const runeY = U * 0.65;
  b.torus("glowViolet", runeRadius, U * 0.45, 0, runeY, 0, { rx: Math.PI / 2, radialSegments: 4, tubularSegments: 36 });
  b.torus("glowMagenta", runeRadius * 0.72, U * 0.3, 0, runeY + U * 0.05, 0, { rx: Math.PI / 2, radialSegments: 4, tubularSegments: 30 });
  for (let index = 0; index < 18; index += 1) {
    const angle = (index / 18) * Math.PI * 2;
    const cr = runeRadius * 0.86;
    const x = Math.cos(angle) * cr;
    const z = Math.sin(angle) * cr;
    if (index % 2 === 0) {
      b.box("glowViolet", U * 1.6, U * 0.45, W * 0.036, x, runeY, z, { ry: -angle });
    } else {
      b.box("glowCyan", W * 0.024, U * 0.5, W * 0.024, x, runeY, z, { ry: -angle + Math.PI / 4 });
    }
  }
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    b.octa("glowCyan", U * 1.4, Math.cos(angle) * runeRadius * 0.55, runeY + U * 0.5, Math.sin(angle) * runeRadius * 0.55, { sy: 0.55 });
  }

  /* ------------------------------ cathedral ------------------------------ */
  const keepW = W * 0.33;
  const keepD = D * 0.27;
  const keepZ = -D * 0.03;
  const keepBase = H * 0.055;
  const keepH = H * 0.25;
  b.box("obsidian", keepW * 1.08, H * 0.045, keepD * 1.08, 0, 0, keepZ, { ry: Math.PI / 12 });
  b.box("stoneDark", keepW, keepH, keepD, 0, keepBase, keepZ);
  b.box("stonePurple", keepW * 1.02, U * 1.8, keepD * 1.02, 0, keepBase + keepH * 0.5, keepZ);
  b.box("trim", keepW * 1.06, U * 1.2, keepD * 1.06, 0, keepBase + keepH - U * 0.4, keepZ);
  // Slender pilasters and glowing lancets along the nave flanks.
  [-0.42, -0.22, 0.22, 0.42].forEach((ratio, index) => {
    b.box("stonePurple", W * 0.022, keepH * 0.95, W * 0.026, ratio * keepW, keepBase, keepZ + keepD * 0.5 + U * 0.3);
    if (index === 0 || index === 3) {
      b.octa("glowCyan", U * 1.3, ratio * keepW, keepBase + keepH * 0.98 + U * 1.3, keepZ + keepD * 0.5 + U * 0.3, { sy: 1.7 });
    }
  });
  // Gothic front gable.
  const frontZ = keepZ + keepD * 0.5;
  b.extrude("stoneDark", gableShape(keepW * 1.1, H * 0.095), U * 2.0, 0, keepBase + keepH, frontZ + U * 0.8, { bevel: U * 0.35 });
  b.extrude("trim", gableShape(keepW * 0.1, H * 0.032), U * 1.2, 0, keepBase + keepH, frontZ + U * 2.2);
  // Rose window in the gable: trim ring, glowing panes, radial spokes.
  const roseY = keepBase + keepH + H * 0.036;
  const roseZ = frontZ + U * 2.9;
  b.torus("glowMagenta", W * 0.05, U * 1.05, 0, roseY, roseZ);
  b.cyl("glowViolet", W * 0.041, W * 0.041, U * 0.9, 12, 0, roseY - U * 0.45, roseZ + U * 0.15, { rx: Math.PI / 2 });
  b.octa("glowCyan", W * 0.026, 0, roseY, roseZ + U * 0.75, { sz: 0.5 });
  for (let spoke = 0; spoke < 8; spoke += 1) {
    const angle = (spoke / 8) * Math.PI * 2;
    b.box("obsidian", W * 0.008, W * 0.042, U * 0.5, Math.sin(angle) * W * 0.023, roseY + Math.cos(angle) * W * 0.023, roseZ + U * 0.6, {
      rz: -angle,
    });
  }
  // Pointed portal with layered trim, glowing veil and dark inner arch.
  b.extrude("stonePurple", archShape(keepW * 0.34, keepH * 0.72), U * 2.2, 0, keepBase, frontZ + U * 1.4, { bevel: U * 0.45 });
  b.extrude("trim", archShape(keepW * 0.26, keepH * 0.62), U * 1.4, 0, keepBase + U * 0.5, frontZ + U * 2.6);
  b.extrude("portal", archShape(keepW * 0.19, keepH * 0.53), U * 1.0, 0, keepBase + U * 1.1, frontZ + U * 3.2);
  b.extrude("obsidian", archShape(keepW * 0.09, keepH * 0.4), U * 0.8, 0, keepBase + U * 1.5, frontZ + U * 3.7);
  // Gate keystone crystal and flanking torch crystals.
  b.octa("glowCyan", U * 1.85, 0, keepBase + keepH * 0.68, frontZ + U * 4.0, { sy: 1.8, sz: 0.6 });
  [-1, 1].forEach((side) => {
    b.cyl("trim", U * 0.9, U * 1.15, H * 0.085, 6, side * keepW * 0.3, 0, frontZ + U * 3.4);
    b.octa(side > 0 ? "glowMagenta" : "glowCyan", U * 1.7, side * keepW * 0.3, H * 0.085 + U * 2.3, frontZ + U * 3.4, { sy: 1.7 });
  });
  // Flying buttresses on both flanks.
  [-1, 1].forEach((side) => {
    [-0.1, 0.04, 0.16].forEach((zRatio, index) => {
      const bx = side * W * 0.2;
      const bz = keepZ + zRatio * D * 2;
      const bh = keepH * (0.6 + index * 0.08);
      b.box("stoneDark", W * 0.03, bh, W * 0.03, bx, keepBase, bz);
      b.box("stoneDark", W * 0.024, W * 0.13, W * 0.026, bx - side * W * 0.04, keepBase + bh * 0.74, bz, { rz: side * 0.72 });
      b.octa("glowViolet", U * 1.05, bx, keepBase + bh + U * 1.0, bz, { sy: 1.5 });
    });
  });
  // Main portal stairs with levitating paver stones.
  stairs(b, "obsidian", 0, keepBase + U * 0.8, frontZ + U * 4.2, keepW * 0.36, 4, D * 0.04, U * 0.62);
  for (let index = 0; index < 3; index += 1) {
    b.slab(index % 2 ? "stonePurple" : "obsidian", W * (0.08 - index * 0.015), D * 0.035, U * 0.8, (index % 2 ? 1 : -1) * U * 2, U * 1.0 + index * H * 0.018, frontZ + D * (0.36 + index * 0.055), {
      ry: (index % 2 ? 1 : -1) * 0.12,
    });
  }

  /* --------------------------- twin side towers -------------------------- */
  arcanumTower(b, -W * 0.28, D * 0.01, W * 0.06, H * 0.56, W, U, H, 1);
  arcanumTower(b, W * 0.28, -D * 0.01, W * 0.058, H * 0.53, W, U, H, 2);
  // Connecting curtain walls with glowing diamond studs.
  [-1, 1].forEach((side) => {
    b.box("stoneDark", W * 0.07, H * 0.16, D * 0.05, side * W * 0.21, 0, keepZ + keepD * 0.16, { ry: side * -0.35 });
    b.box("stonePurple", W * 0.075, U * 1.4, D * 0.055, side * W * 0.21, H * 0.16, keepZ + keepD * 0.16, { ry: side * -0.35 });
    diamondMotif(b, "glowViolet", W * 0.024, side * W * 0.2, H * 0.1, keepZ + keepD * 0.25, Math.PI / 4, 0.5);
  });

  /* ----------------------- central spire & orrery ------------------------ */
  const spireZ = keepZ - D * 0.05;
  const spireBase = keepBase + keepH - U * 0.4;
  const spireShaftH = H * 0.22;
  b.cyl("obsidian", W * 0.05, W * 0.075, spireShaftH, 8, 0, spireBase, spireZ, { ry: Math.PI / 8 });
  b.torus("trim", W * 0.062, U * 0.9, 0, spireBase + spireShaftH * 0.4, spireZ, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 12 });
  b.cyl("stonePurple", W * 0.074, W * 0.056, U * 2.4, 8, 0, spireBase + spireShaftH, spireZ, { ry: Math.PI / 8 });
  b.cyl("glowViolet", W * 0.038, W * 0.042, U * 3.2, 8, 0, spireBase + spireShaftH + U * 2.4, spireZ);
  // Open crown of levitating obsidian ribs.
  const crownY = spireBase + spireShaftH + U * 5.2;
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const ribH = H * 0.07;
    b.box("obsidian", W * 0.017, ribH, W * 0.017, Math.cos(angle) * W * 0.055, crownY, spireZ + Math.sin(angle) * W * 0.055, { ry: -angle });
    b.octa("glowCyan", U * 0.95, Math.cos(angle) * W * 0.055, crownY + ribH + U * 0.7, spireZ + Math.sin(angle) * W * 0.055, { sy: 1.6 });
  }
  // Levitating spire fragments rising into the crystal orrery.
  const orbY = crownY + H * 0.17;
  [0.55, 0.8, 0.7].forEach((scale, index) => {
    const y = crownY + H * (0.035 + index * 0.045);
    b.octa(index === 1 ? "crystalDark" : "crystal", W * 0.036 * scale, 0, y, spireZ, { sy: 1.7, ry: index * 0.7 });
    b.torus(index === 1 ? "glowMagenta" : "glowViolet", W * (0.062 - index * 0.01), U * 0.55, 0, y, spireZ, {
      rx: Math.PI / 2 + 0.2 * (index % 2 ? 1 : -1),
      rz: 0.2 * index,
      tubularSegments: 14,
      radialSegments: 4,
    });
  });
  // Arcane orrery: large central crystal, two tilted orbit rings, satellites.
  b.octa("crystal", W * 0.062, 0, orbY, spireZ, { sy: 1.75, ry: 0.6 });
  b.octa("glowMagenta", W * 0.03, 0, orbY, spireZ, { sy: 1.5, ry: 0.6 });
  b.torus("trim", W * 0.13, U * 0.85, 0, orbY - H * 0.012, spireZ, { rx: Math.PI / 2 + 0.12, rz: 0.22, tubularSegments: 30, radialSegments: 5 });
  b.torus("glowViolet", W * 0.155, U * 0.65, 0, orbY, spireZ, { rx: Math.PI / 2 - 0.5, rz: -0.4, tubularSegments: 30, radialSegments: 4 });
  b.torus("glowCyan", W * 0.1, U * 0.45, 0, orbY + H * 0.012, spireZ, { rx: Math.PI / 2 + 0.72, rz: 0.5, tubularSegments: 24, radialSegments: 4 });
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2 + 0.4;
    const ox = Math.cos(angle) * W * 0.13;
    const oz = Math.sin(angle) * W * 0.13;
    b.octa(index % 2 ? "glowMagenta" : "glowCyan", U * 1.55, ox, orbY - H * 0.012 + Math.sin(angle * 2) * U * 2, spireZ + oz, { sy: 1.4 });
  }

  /* ---------------------- crystal clusters & monoliths ------------------- */
  const crystalSites: Array<[number, number, number, number, string]> = [
    [-0.37, 0.15, 0.03, 0.17, "crystal"],
    [0.38, 0.12, 0.028, 0.15, "crystalDark"],
    [-0.33, 0.27, 0.022, 0.12, "crystal"],
    [0.32, 0.27, 0.022, 0.13, "crystal"],
    [-0.24, -0.3, 0.026, 0.15, "crystal"],
    [0.25, -0.29, 0.025, 0.14, "crystalDark"],
  ];
  crystalSites.forEach(([nx, nz, radius, heightFactor, key], index) => {
    const x = nx * W;
    const z = nz * D;
    const height = H * heightFactor;
    crystalShard(b, key, index % 2 ? "glowCyan" : "glowMagenta", x, 0, z, W * radius, height, 0.08 * (index % 2 ? 1 : -1), 0.1 * index, 5);
    crystalShard(b, index % 2 ? "crystalDark" : "crystal", null, x + W * 0.022, 0, z + D * 0.015, W * radius * 0.62, height * 0.66, 0.25, -0.26, 5);
    crystalShard(b, key, null, x - W * 0.02, 0, z + D * 0.02, W * radius * 0.5, height * 0.52, -0.22, 0.3, 5);
  });
  // Floating monolith rocks carrying crystals around the mid-air ring.
  const floaters: Array<[number, number, number]> = [
    [-0.39, 0.29, 0.14], [0.4, 0.24, 0.18], [-0.31, -0.24, 0.23], [0.34, -0.2, 0.26], [0.0, 0.4, 0.16],
  ];
  floaters.forEach(([nx, nz, yFactor], index) => {
    const x = nx * W;
    const z = nz * D;
    const y = H * yFactor;
    b.rock("obsidian", W * 0.04, x, y, z, { sy: 0.55, ry: index * 1.3, shape: "octa" });
    b.octa(index % 2 ? "crystal" : "glowCyan", W * 0.026, x, y + W * 0.045, z, { sy: 1.5, ry: index });
  });

  // Observatory annex on the left front: dome, glowing oculus and telescope.
  const domeX = -W * 0.31;
  const domeZ = D * 0.15;
  b.cyl("stoneDark", W * 0.062, W * 0.07, H * 0.075, 9, domeX, 0, domeZ);
  b.cyl("stonePurple", W * 0.066, W * 0.066, U * 1.2, 9, domeX, H * 0.075, domeZ);
  b.sphere("stonePurple", W * 0.056, domeX, H * 0.075 + U * 1.2 + W * 0.02, domeZ, { sy: 0.85, segments: 10 });
  b.cyl("glowCyan", W * 0.018, W * 0.018, U * 0.8, 8, domeX, H * 0.075 + U * 1.2 + W * 0.072, domeZ + W * 0.03, { rx: -0.4 });
  b.cyl("trim", U * 1.5, U * 2.0, H * 0.1, 7, domeX - W * 0.035, H * 0.075 + U * 1.2 + W * 0.04, domeZ - W * 0.02, { rx: 0.5, rz: -0.6 });
  b.octa("glowMagenta", U * 1.3, domeX - W * 0.035, H * 0.075 + U * 1.2 + W * 0.04 + H * 0.05, domeZ - W * 0.02, { sy: 1.4 });

  // Portal shrine arch on the right front with floating crystal key.
  const shrineX = W * 0.34;
  const shrineZ = D * 0.17;
  b.box("stoneDark", W * 0.06, H * 0.025, W * 0.06, shrineX, 0, shrineZ);
  [-1, 1].forEach((side) => {
    b.box("stonePurple", W * 0.018, H * 0.15, W * 0.018, shrineX + side * W * 0.036, H * 0.025, shrineZ);
    b.octa("glowViolet", U * 1.2, shrineX + side * W * 0.036, H * 0.185, shrineZ, { sy: 1.5 });
  });
  b.extrude("glowViolet", archShape(W * 0.072, H * 0.05), U * 0.8, shrineX, H * 0.15, shrineZ);
  b.extrude("portal", archShape(W * 0.052, H * 0.13), U * 0.6, shrineX, H * 0.028, shrineZ + U * 0.4);
  b.octa("glowCyan", U * 1.6, shrineX, H * 0.2 + U * 2.2, shrineZ, { sy: 1.8 });

  // Drifting arcane motes & rune glyphs.
  for (let index = 0; index < 18; index += 1) {
    const angle = index * 2.399 + 0.2;
    const radius = W * (0.16 + ((index * 7) % 6) * 0.042);
    const y = H * (0.2 + ((index * 13) % 10) * 0.065);
    const key = index % 4 === 0 ? "glowMagenta" : index % 3 === 0 ? "glowCyan" : "glowViolet";
    b.octa(key, U * (0.85 + (index % 3) * 0.35), Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.75 + D * 0.01, { sy: 1.6, sz: 0.7 });
  }
};
