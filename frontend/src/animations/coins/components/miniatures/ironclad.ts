/* HOUSE 5 — IRONCLAD: Tidebreaker, the Ironclad Ocean Bastion.
 * A riveted iron-and-bronze sea fortress rising from tide pools and sea stacks:
 * trident-crested sluice gate pouring a glowing tide into the harbor, tall
 * lighthouse with twin light beams, bronze-domed turret, cannon barbettes,
 * timber pier with a moored sailing ship, coral gardens and curling kraken
 * tentacles. */

import { Shape } from "three";
import { MiniBuilder, crystalShard } from "@/animations/coins/environment/miniatureBuilder";
import {
  archShape,
  bannerShape,
  crenellateLine,
  crenellateLineZ,
  footprintBounds,
  gableShape,
  type MiniatureGenerator,
} from "./generatorTypes";

function foamRing(b: MiniBuilder, x: number, z: number, radius: number, y: number, U: number, count = 7): void {
  b.torus("waterFoam", radius, U * 0.85, x, y, z, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 14 });
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + 0.3;
    b.sphere("waterFoam", radius * 0.22, x + Math.cos(angle) * radius * 1.04, y + U * 0.3, z + Math.sin(angle) * radius * 1.04, {
      sx: 1.3,
      sy: 0.45,
      segments: 6,
    });
  }
}

function coralBush(b: MiniBuilder, x: number, z: number, scale: number, seed: number): void {
  for (let branch = 0; branch < 3; branch += 1) {
    const angle = seed + (branch / 3) * Math.PI * 2;
    const lean = scale * (0.34 + branch * 0.12);
    const points: Array<[number, number, number]> = [
      [x, 0, z],
      [x + Math.cos(angle) * lean * 0.4, scale * 0.5, z + Math.sin(angle) * lean * 0.4],
      [x + Math.cos(angle) * lean * 0.9, scale * (0.95 + branch * 0.2), z + Math.sin(angle) * lean * 0.9],
      [x + Math.cos(angle + 0.5) * lean * 1.25, scale * (1.32 + branch * 0.24), z + Math.sin(angle + 0.5) * lean * 1.25],
    ];
    b.tube("coral", points, scale * 0.075, 0, 0, 0, { segments: 7, radialSegments: 5 });
    b.sphere(branch % 2 ? "coral" : "lanternGlow", scale * 0.09, points[3][0], points[3][1], points[3][2], { segments: 6 });
    b.sphere("coral", scale * 0.065, points[2][0], points[2][1] + scale * 0.05, points[2][2], { segments: 6 });
  }
}

function krakenTentacle(
  b: MiniBuilder,
  points: readonly (readonly [number, number, number])[],
  radius: number,
  seed: number,
): void {
  b.tube("water", points, radius, 0, 0, 0, { segments: 18, radialSegments: 7 });
  // Suckers and a glowing bioluminescent tip.
  for (let index = 2; index < points.length; index += 1) {
    const point = points[index];
    for (let side = 0; side < 2; side += 1) {
      const angle = seed + index * 1.4 + side * Math.PI;
      b.sphere(
        "tealGlow",
        radius * (0.34 - index * 0.03),
        point[0] + Math.cos(angle) * radius * 0.88,
        point[1] + Math.sin(angle) * radius * 0.5,
        point[2] + Math.sin(angle) * radius * 0.45,
        { segments: 6 },
      );
    }
  }
  const last = points[points.length - 1];
  b.octa("tealGlow", radius * 1.15, last[0], last[1], last[2], { sy: 1.8 });
}

function ironcladTower(
  b: MiniBuilder,
  x: number,
  z: number,
  radius: number,
  towerH: number,
  H: number,
  U: number,
  W: number,
  seed: number,
): void {
  const shaft = towerH * 0.66;
  b.cyl("stone", radius * 1.12, radius * 1.24, H * 0.035, 10, x, 0, z);
  b.cyl("stone", radius * 0.86, radius, shaft * 0.5, 10, x, 0, z);
  b.cyl("iron", radius * 0.8, radius * 0.9, shaft * 0.5, 10, x, shaft * 0.5, z);
  // Riveted iron bands + bronze collars.
  [0.2, 0.48, 0.74, 0.98].forEach((ratio, index) => {
    b.torus(index % 2 ? "bronze" : "ironDark", radius * (1.02 - ratio * 0.1), U * 0.95, x, shaft * ratio, z, {
      rx: Math.PI / 2,
      radialSegments: 5,
      tubularSegments: 14,
    });
  });
  for (let band = 0; band < 3; band += 1) {
    for (let stud = 0; stud < 8; stud += 1) {
      const angle = (stud / 8) * Math.PI * 2 + band * 0.3;
      b.sphere("bronze", U * 0.8, x + Math.cos(angle) * radius * 0.95, shaft * (0.28 + band * 0.22), z + Math.sin(angle) * radius * 0.95, { segments: 5 });
    }
  }
  // Portholes glow warm around the shaft.
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((angle) => {
    b.torus("bronze", radius * 0.2, U * 0.55, x + Math.sin(angle) * radius * 0.9, shaft * 0.62, z + Math.cos(angle) * radius * 0.9, {
      rx: Math.PI / 2,
      ry: 0,
      rz: 0,
    });
    b.sphere("lanternGlow", radius * 0.16, x + Math.sin(angle) * radius * 0.9, shaft * 0.62, z + Math.cos(angle) * radius * 0.9, { segments: 6 });
  });
  // Gallery + railing.
  b.cyl("ironDark", radius * 1.34, radius * 0.98, U * 2.0, 10, x, shaft, z);
  b.torus("bronze", radius * 1.34, U * 0.65, x, shaft + U * 2.0, z, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 16 });
  for (let post = 0; post < 8; post += 1) {
    const angle = (post / 8) * Math.PI * 2;
    b.box("bronze", U * 0.55, U * 2.2, U * 0.55, x + Math.cos(angle) * radius * 1.28, shaft + U * 1.5, z + Math.sin(angle) * radius * 1.28);
  }
  // Lantern room with glowing glass and iron mullions.
  const lanternBase = shaft + U * 2.0;
  const lanternH = H * 0.07;
  b.cyl("tealGlow", radius * 0.6, radius * 0.66, lanternH * 0.62, 10, x, lanternBase, z);
  b.cyl("lanternGlow", radius * 0.46, radius * 0.52, lanternH * 0.66, 10, x, lanternBase + lanternH * 0.05, z);
  for (let mullion = 0; mullion < 6; mullion += 1) {
    const angle = (mullion / 6) * Math.PI * 2;
    b.box("ironDark", U * 0.55, lanternH * 0.7, U * 0.55, x + Math.cos(angle) * radius * 0.66, lanternBase, z + Math.sin(angle) * radius * 0.66);
  }
  b.cyl("ironDark", radius * 0.9, radius * 0.74, U * 1.4, 10, x, lanternBase + lanternH * 0.68, z);
  b.cone("rust", radius * 0.94, H * 0.09, 10, x, lanternBase + lanternH * 0.68 + U * 1.4, z);
  b.sphere("bronze", U * 1.3, x, lanternBase + lanternH * 0.68 + U * 1.4 + H * 0.09 + U * 1.2, z, { segments: 7 });
  // Lighthouse beam: two luminous cones of light streaming from the lantern room.
  const beamY = lanternBase + lanternH * 0.42;
  b.octa("tealGlow", W * 0.07, x - W * 0.115, beamY, z + U * 2.2, { sx: 2.1, sy: 0.34, sz: 0.42 });
  b.octa("tealGlow", W * 0.07, x + W * 0.115, beamY, z + U * 2.2, { sx: 2.1, sy: 0.34, sz: 0.42 });
  // Coral-orange pennant.
  b.extrude("coral", bannerShape(W * 0.032, H * 0.075), U * 0.5, x - radius * 0.5, lanternBase + lanternH * 0.68 + U * 1.4 + H * 0.075, z + radius * 0.7);
  void seed;
}

export const buildIronclad: MiniatureGenerator = (b, dims) => {
  const { W, D, H, U } = footprintBounds(dims);

  /* --------------------------- sea, rocks, foam -------------------------- */
  b.cyl("ironDark", W * 0.3, W * 0.38, H * 0.06, 9, 0, 0, -D * 0.04);
  const seaRocks: Array<[number, number, number, number]> = [
    [-0.39, 0.15, 0.11, 0.52], [-0.31, 0.31, 0.08, 0.42], [-0.14, 0.4, 0.065, 0.34],
    [0.15, 0.4, 0.07, 0.36], [0.35, 0.3, 0.09, 0.46], [0.41, 0.07, 0.1, 0.56],
    [0.34, -0.19, 0.105, 0.66], [-0.36, -0.16, 0.105, 0.62], [-0.2, -0.36, 0.08, 0.76],
    [0.18, -0.36, 0.085, 0.78], [0.0, -0.38, 0.085, 0.6],
  ];
  seaRocks.forEach(([nx, nz, size, yFactor], index) => {
    b.rock(index % 3 === 0 ? "ironDark" : "stone", W * size, nx * W, H * yFactor * 0.14, nz * D, {
      sy: 0.64,
      ry: index * 0.9,
    });
    if (index % 2 === 0) {
      b.sphere("waterFoam", W * size * 0.9, nx * W, H * yFactor * 0.09, nz * D + W * size * 0.7, { sx: 1.4, sy: 0.36, sz: 1.0, segments: 6 });
    }
  });
  // Harbor tide pools with luminous rims and ripples.
  const pools: Array<[number, number, number]> = [
    [-W * 0.14, D * 0.31, W * 0.1], [W * 0.18, D * 0.31, W * 0.105], [-W * 0.36, D * 0.05, W * 0.045],
  ];
  pools.forEach(([px, pz, pr], index) => {
    b.cyl("water", pr, pr * 1.04, U * 0.6, 12, px, U * 0.42, pz);
    b.torus("tealGlow", pr, U * 0.5, px, U * 0.98, pz, { rx: Math.PI / 2, radialSegments: 4, tubularSegments: 18 });
    b.torus("waterFoam", pr * 0.55, U * 0.35, px, U * 1.02, pz, { rx: Math.PI / 2, radialSegments: 4, tubularSegments: 12 });
    if (index === 1) {
      b.box("wood", pr * 1.3, U * 0.7, U * 2.2, px, U * 0.9, pz - pr * 0.35, { ry: 0.12 });
      b.box("wood", pr * 1.3, U * 0.7, U * 2.2, px + U * 1.5, U * 0.9, pz + pr * 0.15, { ry: -0.1 });
    }
  });

  /* ----------------------- fortress keep & sluice gate ------------------- */
  const keepW = W * 0.39;
  const keepD = D * 0.28;
  const keepZ = -D * 0.04;
  const keepBase = H * 0.06;
  const keepH = H * 0.24;
  const frontZ = keepZ + keepD * 0.5;
  b.box("stone", keepW * 1.08, H * 0.045, keepD * 1.08, 0, 0, keepZ, { ry: Math.PI / 14 });
  b.box("stone", keepW, keepH * 0.56, keepD, 0, keepBase, keepZ);
  b.box("iron", keepW * 1.015, keepH * 0.42, keepD * 1.015, 0, keepBase + keepH * 0.56, keepZ);
  // Riveted iron belt + iron corner straps.
  b.box("ironDark", keepW * 1.05, U * 1.5, keepD * 1.05, 0, keepBase + keepH * 0.56, keepZ);
  b.box("ironDark", keepW * 1.07, U * 1.6, keepD * 1.07, 0, keepBase + keepH - U * 0.4, keepZ);
  [-1, 1].forEach((side) => {
    [-0.46, 0.46].forEach((depthRatio) => {
      b.box("ironDark", W * 0.026, keepH, W * 0.03, side * keepW * 0.49, keepBase, keepZ + depthRatio * keepD);
    });
    crenellateLineZ(b, "ironDark", side * keepW * 0.49, keepBase + keepH + U * 1.2, keepZ, keepD * 0.9, W * 0.028, U * 2.0, W * 0.026, 4);
  });
  crenellateLine(b, "ironDark", -keepW * 0.32, keepBase + keepH + U * 1.2, keepZ + keepD * 0.46, keepW * 0.3, W * 0.028, U * 2.0, W * 0.026, 3);
  crenellateLine(b, "ironDark", keepW * 0.32, keepBase + keepH + U * 1.2, keepZ + keepD * 0.46, keepW * 0.3, W * 0.028, U * 2.0, W * 0.026, 3);
  // Rivet rows across the front iron plates.
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      if (row > 0 && col >= 3 && col <= 5) continue;
      b.sphere("bronze", U * 0.85, -keepW * 0.44 + col * keepW * 0.11, keepBase + keepH * (0.6 + row * 0.135), frontZ + U * 0.5, { segments: 5, sx: 0.7 });
    }
  }
  [-0.22, 0.22].forEach((ratio) => {
    [0.62, 0.78].forEach((heightRatio) => {
      b.torus("bronze", W * 0.024, U * 0.65, ratio * keepW, keepBase + keepH * heightRatio, frontZ + U * 0.7);
      b.sphere("lanternGlow", W * 0.019, ratio * keepW, keepBase + keepH * heightRatio, frontZ + U * 0.9, { segments: 7 });
    });
  });
  // Sluice gate arch with bronze frame and glowing tide pouring into harbor.
  b.extrude("ironDark", archShape(keepW * 0.34, keepH * 0.66), U * 2.4, 0, keepBase, frontZ + U * 1.2, { bevel: U * 0.4 });
  b.extrude("bronze", archShape(keepW * 0.29, keepH * 0.6), U * 1.3, 0, keepBase + U * 0.3, frontZ + U * 2.6);
  b.extrude("tealGlow", archShape(keepW * 0.21, keepH * 0.52), U * 1.0, 0, keepBase + U * 0.8, frontZ + U * 3.2);
  b.extrude("water", archShape(keepW * 0.15, keepH * 0.38), U * 0.9, 0, keepBase + U * 1.2, frontZ + U * 3.7);
  for (let bar = -1; bar <= 1; bar += 1) {
    b.box("ironDark", U * 1.0, keepH * 0.52, U * 1.0, bar * keepW * 0.085, keepBase + U * 1.5, frontZ + U * 4.1);
  }
  // Sloping water chute down the gate steps into the front pool.
  for (let step = 0; step < 5; step += 1) {
    const t = step / 4;
    const y = keepBase + H * (0.06 - t * 0.055);
    const z = frontZ + U * 4.6 + step * D * 0.075;
    const w = keepW * (0.2 + t * 0.05);
    b.box("water", w, U * 1.3, D * 0.06, 0, y, z, { rx: 0.25 });
    b.box("tealGlow", w * 0.42, U * 0.7, D * 0.05, 0, y + U * 1.1, z, { rx: 0.25 });
    b.box("waterFoam", w * 0.86, U * 0.8, U * 2.2, 0, y - U * 0.5, z + D * 0.028, { rx: 0.25 });
  }
  b.sphere("waterFoam", W * 0.055, 0, U * 1.4, frontZ + D * 0.42, { sx: 1.5, sy: 0.42, sz: 1.0, segments: 7 });
  // Grand trident crest mounted above the sluice gate.
  const crestY = keepBase + keepH * 0.72;
  const crestZ = frontZ + U * 3.6;
  b.box("ironDark", W * 0.2, H * 0.035, U * 1.4, 0, crestY, frontZ + U * 1.0);
  b.cyl("bronze", U * 0.95, U * 1.15, H * 0.15, 7, 0, crestY, crestZ);
  b.box("bronze", W * 0.13, U * 1.5, U * 1.5, 0, crestY + H * 0.115, crestZ);
  [-0.065, 0, 0.065].forEach((offset, index) => {
    const prongX = offset * W;
    const prongBottom = crestY + H * (index === 1 ? 0.145 : 0.12);
    const prongH = H * (index === 1 ? 0.075 : 0.06);
    b.cyl("bronze", U * 0.65, U * 0.9, prongH * 0.7, 6, prongX, prongBottom, crestZ);
    b.cone("bronze", U * 1.25, prongH * 0.55, 6, prongX, prongBottom + prongH * 0.7, crestZ);
  });
  b.octa("tealGlow", U * 1.7, 0, crestY + H * 0.075, crestZ + U * 1.1, { sy: 1.6, sz: 0.7 });
  [-1, 1].forEach((side) => {
    b.octa("lanternGlow", U * 1.3, side * keepW * 0.22, keepBase + keepH * 0.96, frontZ + U * 2.2, { sy: 1.6 });
  });

  // Squat bronze-domed citadel turret on the keep roof.
  const domeX = W * 0.09;
  const domeZ = keepZ - D * 0.02;
  b.cyl("ironDark", W * 0.078, W * 0.088, H * 0.07, 10, domeX, keepBase + keepH, domeZ);
  b.torus("bronze", W * 0.08, U * 0.8, domeX, keepBase + keepH + H * 0.068, domeZ, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 14 });
  b.sphere("bronze", W * 0.075, domeX, keepBase + keepH + H * 0.07 + W * 0.012, domeZ, { sx: 1.05, sy: 0.72, segments: 12 });
  b.cyl("lanternGlow", W * 0.015, W * 0.018, U * 2.2, 6, domeX, keepBase + keepH + H * 0.07 + W * 0.07, domeZ);
  b.cone("rust", W * 0.02, H * 0.03, 6, domeX, keepBase + keepH + H * 0.07 + W * 0.07 + U * 2.2, domeZ);

  /* ------------------------------- lighthouse ---------------------------- */
  ironcladTower(b, -W * 0.28, -D * 0.04, W * 0.064, H * 0.74, H, U, W, 1);
  // Bronze-domed secondary turret on the right flank.
  const turretX = W * 0.29;
  const turretZ = -D * 0.02;
  b.cyl("stone", W * 0.06, W * 0.07, H * 0.05, 10, turretX, 0, turretZ);
  b.cyl("iron", W * 0.052, W * 0.06, H * 0.2, 10, turretX, H * 0.04, turretZ);
  b.torus("bronze", W * 0.56 * 0.1, U * 0.85, turretX, H * 0.24, turretZ, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 14 });
  b.cyl("ironDark", W * 0.066, W * 0.056, U * 2.2, 10, turretX, H * 0.24, turretZ);
  b.sphere("bronze", W * 0.056, turretX, H * 0.24 + U * 2.2 + W * 0.008, turretZ, { sy: 0.85, segments: 10 });
  b.cone("rust", W * 0.022, H * 0.04, 7, turretX, H * 0.24 + U * 2.2 + W * 0.052, turretZ);
  b.cyl("lanternGlow", W * 0.015, W * 0.015, U * 1.2, 6, turretX, H * 0.12, turretZ + W * 0.058, { rx: Math.PI / 2 });
  b.extrude("coral", bannerShape(W * 0.03, H * 0.065), U * 0.5, turretX + W * 0.01, H * 0.24 + U * 4, turretZ);

  // Sea stack beacon at the rear-left.
  const stackX = -W * 0.36;
  const stackZ = -D * 0.2;
  b.cyl("stone", W * 0.05, W * 0.07, H * 0.17, 7, stackX, 0, stackZ, { rz: 0.08 });
  b.rock("stone", W * 0.055, stackX - W * 0.02, H * 0.06, stackZ + D * 0.04);
  b.torus("bronze", W * 0.038, U * 0.7, stackX - H * 0.01, H * 0.165, stackZ, { rx: Math.PI / 2, radialSegments: 5, tubularSegments: 12 });
  b.sphere("lanternGlow", W * 0.025, stackX - H * 0.01, H * 0.2, stackZ, { segments: 8 });
  foamRing(b, stackX, stackZ, W * 0.075, U * 1.2, U, 6);

  /* ----------------------- cannons, anchor, crane ------------------------ */
  [-1, 1].forEach((side) => {
    const cx = side * keepW * 0.36;
    const cz = frontZ + U * 2.2;
    const platformY = keepBase + keepH * 0.34;
    b.cyl("stone", W * 0.04, W * 0.046, H * 0.06, 8, cx, 0, cz);
    b.box("wood", W * 0.045, U * 1.5, D * 0.08, cx, platformY + H * 0.06, cz + D * 0.015);
    b.cyl("ironDark", U * 1.6, U * 2.2, W * 0.17, 10, cx, platformY + H * 0.06 + H * 0.018 - W * 0.085, cz + D * 0.04, {
      rx: Math.PI / 2,
      ry: side * 0.22,
    });
    b.torus("bronze", U * 2.1, U * 0.55, cx, platformY + H * 0.06 + H * 0.018, cz + D * 0.04 + W * 0.085);
    b.cyl("wood", W * 0.018, W * 0.018, U * 1.6, 8, cx - W * 0.032, platformY + H * 0.06 - U * 0.8, cz + D * 0.03, { rx: Math.PI / 2 });
    b.cyl("wood", W * 0.018, W * 0.018, U * 1.6, 8, cx + W * 0.032, platformY + H * 0.06 - U * 0.8, cz + D * 0.03, { rx: Math.PI / 2 });
  });
  // Heavy bronze anchor leaning against the keep's front-left wall.
  const anchorX = -keepW * 0.37;
  const anchorZ = frontZ + U * 3.2;
  b.torus("bronze", W * 0.036, U * 0.85, anchorX, keepBase + H * 0.05, anchorZ, { rz: 0.3 });
  b.box("ironDark", W * 0.014, H * 0.15, U * 0.9, anchorX + W * 0.012, keepBase + H * 0.03, anchorZ, { rz: 0.26 });
  b.box("bronze", W * 0.075, U * 1.1, U * 1.0, anchorX + W * 0.045, keepBase + H * 0.145, anchorZ, { rz: 0.26 });
  b.torus("bronze", W * 0.018, U * 0.65, anchorX - W * 0.018, keepBase + H * 0.188, anchorZ);
  [-1, 1].forEach((side) => {
    b.cone("bronze", W * 0.016, W * 0.05, 5, anchorX + side * W * 0.028 + W * 0.04, keepBase + H * 0.045, anchorZ, { rz: side * 0.8 + 0.26 });
  });
  // Sluice-side staircase along the keep front.
  for (let step = 0; step < 4; step += 1) {
    b.box("stone", W * 0.22 - step * W * 0.025, U * 1.2, D * 0.035, keepW * 0.5 + W * 0.02, keepBase + H * 0.06 - step * H * 0.012, frontZ + U * 2.4 + step * D * 0.05, { ry: -0.2 });
  }

  /* ------------------------------ harbor pier ---------------------------- */
  const pierStartX = -W * 0.04;
  const pierStartZ = frontZ + D * 0.28;
  for (let plank = 0; plank < 6; plank += 1) {
    const t = plank / 5;
    const px = pierStartX + t * W * 0.24;
    const pz = pierStartZ + t * D * 0.06;
    b.box("wood", W * 0.055, U * 1.2, D * 0.085, px, H * 0.035, pz, { ry: 0.5 });
    if (plank % 2 === 0) {
      [-1, 1].forEach((side) => {
        b.cyl("wood", U * 1.1, U * 1.35, H * 0.075, 6, px + side * W * 0.02, -U * 1.2, pz + side * D * 0.022);
      });
    }
  }
  // Pier lanterns + wooden cargo crane.
  const pierEndX = pierStartX + W * 0.24;
  const pierEndZ = pierStartZ + D * 0.06;
  b.cyl("wood", U * 0.8, U * 0.95, H * 0.11, 6, pierEndX, H * 0.035, pierEndZ);
  b.box("wood", W * 0.05, U * 0.8, U * 0.8, pierEndX, H * 0.145, pierEndZ, { rz: 0.1 });
  b.sphere("lanternGlow", W * 0.02, pierEndX + W * 0.03, H * 0.135, pierEndZ, { segments: 7 });
  b.cyl("wood", W * 0.011, W * 0.013, H * 0.1, 6, pierStartX + W * 0.03, H * 0.04, pierStartZ, { rz: -0.25 });
  b.cyl("wood", W * 0.011, W * 0.013, H * 0.1, 6, pierStartX + W * 0.08, H * 0.04, pierStartZ + D * 0.012, { rz: 0.2 });
  b.box("wood", W * 0.07, U * 0.9, U * 0.9, pierStartX + W * 0.055, H * 0.135, pierStartZ, { rz: -0.03 });
  b.cyl("bronze", U * 0.35, U * 0.35, H * 0.05, 4, pierStartX + W * 0.11, H * 0.12, pierStartZ, { rx: 0.3 });
  b.box("wood", W * 0.035, W * 0.035, W * 0.035, pierStartX + W * 0.115, H * 0.045, pierStartZ - U * 0.5);

  /* ------------------------------ moored ship ---------------------------- */
  const shipX = W * 0.275;
  const shipZ = D * 0.22;
  b.sphere("wood", W * 0.088, shipX, U * 1.15, shipZ, { sx: 1.55, sy: 0.34, sz: 0.62, segments: 10 });
  b.box("wood", W * 0.22, U * 1.4, D * 0.055, shipX, U * 1.95, shipZ);
  b.box("bronze", W * 0.24, U * 0.7, D * 0.06, shipX, U * 3.35, shipZ);
  b.box("wood", W * 0.045, U * 2.2, D * 0.06, shipX - W * 0.1, U * 2.1, shipZ, { rz: 0.35 });
  b.box("wood", W * 0.045, U * 2.2, D * 0.06, shipX + W * 0.1, U * 2.1, shipZ, { rz: -0.35 });
  // Mast, yard, sails, pennant.
  b.cyl("wood", U * 0.85, U * 1.05, H * 0.24, 7, shipX, U * 2.4, shipZ);
  b.box("wood", W * 0.15, U * 0.9, U * 0.9, shipX, U * 2.4 + H * 0.205, shipZ, { ry: 0.18 });
  b.plane("sail", W * 0.13, H * 0.115, shipX - W * 0.004, U * 2.4 + H * 0.135, shipZ + U * 0.7, { ry: -0.2 });
  b.plane("sail", W * 0.085, H * 0.075, shipX + W * 0.015, U * 2.4 + H * 0.045, shipZ + U * 0.7, { ry: -0.2 });
  b.plane("coral", W * 0.04, H * 0.035, shipX + W * 0.018, U * 2.4 + H * 0.245, shipZ + U * 0.4, { ry: -0.25 });
  b.plane("coral", W * 0.035, H * 0.032, shipX, U * 2.4 + H * 0.24, shipZ, { ry: 0.3 });
  b.cyl("ironDark", U * 0.4, U * 0.4, H * 0.05, 6, shipX + W * 0.075, U * 1.95, shipZ);
  foamRing(b, shipX, shipZ, W * 0.095, U * 1.1, U * 0.8, 5);

  /* --------------------------- kraken tentacles -------------------------- */
  krakenTentacle(
    b,
    [
      [-W * 0.4, U * 1.0, D * 0.24],
      [-W * 0.31, H * 0.085, D * 0.24],
      [-W * 0.22, H * 0.2, D * 0.19],
      [-W * 0.245, H * 0.31, D * 0.08],
      [-W * 0.335, H * 0.26, -D * 0.01],
    ],
    W * 0.027,
    0.4,
  );
  krakenTentacle(
    b,
    [
      [W * 0.39, U * 1.0, D * 0.09],
      [W * 0.32, H * 0.07, -D * 0.03],
      [W * 0.22, H * 0.17, -D * 0.1],
      [W * 0.2, H * 0.29, -D * 0.22],
      [W * 0.28, H * 0.33, -D * 0.3],
    ],
    W * 0.024,
    1.7,
  );
  krakenTentacle(
    b,
    [
      [W * 0.34, U * 1.0, D * 0.3],
      [W * 0.27, H * 0.06, D * 0.33],
      [W * 0.22, H * 0.13, D * 0.39],
      [W * 0.17, H * 0.1, D * 0.36],
    ],
    W * 0.019,
    2.9,
  );

  /* ------------------- coral gardens, ice-like spires, motes -------------- */
  coralBush(b, -W * 0.33, D * 0.2, H * 0.065, 0.4);
  coralBush(b, W * 0.36, D * 0.08, H * 0.058, 1.3);
  coralBush(b, W * 0.12, D * 0.38, H * 0.05, 2.2);
  coralBush(b, -W * 0.07, -D * 0.35, H * 0.06, 3.1);
  crystalShard(b, "tealGlow", null, -W * 0.38, 0, D * 0.05, W * 0.017, H * 0.09, 0.12, 0.2, 5);
  crystalShard(b, "waterFoam", null, W * 0.31, 0, -D * 0.3, W * 0.016, H * 0.1, -0.2, 0.1, 5);
  // Drifting sea spray, bubbles and lantern motes.
  for (let index = 0; index < 16; index += 1) {
    const angle = index * 2.399 + 0.9;
    const radius = W * (0.16 + ((index * 7) % 6) * 0.043);
    const y = H * (0.12 + ((index * 13) % 10) * 0.06);
    const key = index % 4 === 0 ? "lanternGlow" : index % 3 === 0 ? "waterFoam" : "tealGlow";
    b.octa(key, U * (0.85 + (index % 3) * 0.35), Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.75 + D * 0.02, {
      sy: 1.5,
      sz: 0.7,
    });
  }
  void Shape;
  void gableShape;
};
